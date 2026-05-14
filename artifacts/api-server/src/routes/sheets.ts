import { Router, type IRouter } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
import { v4 as uuidv4 } from "uuid";
import { RouteModel } from "../models/Route.js";
import { SettingsModel } from "../models/Settings.js";
import { GenerationHistoryModel, historyToJson } from "../models/GenerationHistory.js";
import { isMongoConnected } from "../lib/mongodb.js";
import { logger } from "../lib/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.join(__dirname, "../../uploads");
const GENERATED_DIR = path.join(__dirname, "../../generated");

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(GENERATED_DIR)) fs.mkdirSync(GENERATED_DIR, { recursive: true });

// Accept all common spreadsheet types
const ALLOWED_EXTENSIONS = new Set([".xlsx", ".xls", ".xlsm", ".xltx", ".xltm", ".xlsb", ".ods", ".csv"]);

const upload = multer({
  dest: UPLOADS_DIR,
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    // Accept anything spreadsheet-like, or if no extension check mimetype
    const mime = file.mimetype.toLowerCase();
    const isMimeOk =
      mime.includes("spreadsheet") ||
      mime.includes("excel") ||
      mime.includes("xls") ||
      mime.includes("csv") ||
      mime.includes("openxml") ||
      mime.includes("octet-stream");
    if (ALLOWED_EXTENSIONS.has(ext) || isMimeOk || ext === "") {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}. Supported: .xlsx, .xls, .xlsm, .xlsb, .ods, .csv`));
    }
  },
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

const router: IRouter = Router();

// ────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────

function isYellowCell(fill: ExcelJS.Fill | undefined): boolean {
  if (!fill || fill.type !== "pattern" || !fill.fgColor) return false;
  const argb = (fill.fgColor.argb ?? "").toUpperCase();
  if (argb.length < 8) return false;
  const r = parseInt(argb.substring(2, 4), 16);
  const g = parseInt(argb.substring(4, 6), 16);
  const b = parseInt(argb.substring(6, 8), 16);
  return r > 180 && g > 180 && b < 100;
}

function getCellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && "richText" in v)
    return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("");
  if (typeof v === "object" && "result" in v)
    return String((v as ExcelJS.CellFormulaValue).result ?? "");
  if (v instanceof Date) return v.toLocaleDateString("en-IN");
  return String(v);
}

function getCellNumber(cell: ExcelJS.Cell): number | null {
  const v = cell.value;
  if (typeof v === "number") return v;
  if (typeof v === "object" && v !== null && "result" in v) {
    const r = (v as ExcelJS.CellFormulaValue).result;
    if (typeof r === "number") return r;
  }
  const parsed = parseFloat(getCellText(cell));
  return isNaN(parsed) ? null : parsed;
}

interface ColumnMap {
  date?: number;
  from?: number;
  to?: number;
  mode?: number;
  distance?: number;
  rate?: number;
  appliedTA?: number;
  appliedLodging?: number;
  appliedDietary?: number;
  totalApplied?: number;
}

function detectColumns(worksheet: ExcelJS.Worksheet): { colMap: ColumnMap; headerRow: number } {
  const colMap: ColumnMap = {};
  let headerRow = 1;

  const kw: Record<keyof ColumnMap, string[]> = {
    date: ["date", "dt", "day", "dated"],
    from: ["from", "departure", "origin", "place of departure", "from station", "from place"],
    to: ["to", "destination", "arrival", "place of arrival", "to station", "to place"],
    mode: ["mode", "conveyance", "travel by", "by", "vehicle", "mode of travel"],
    distance: ["distance", "km", "kms", "kilometre", "kilometer", "dist", "km travelled"],
    rate: ["rate", "per km", "rate/km", "fare", "rate per km"],
    appliedTA: ["applied ta", "applied t.a", "ta amount", "travel allowance", "fare amount", "applied travel"],
    appliedLodging: ["applied lodging", "lodging", "hotel", "accommodation", "applied hotel", "lodge", "lodging charges", "applied da lodging"],
    appliedDietary: ["applied dietary", "dietary", "food", "meal", "diet", "applied da dietary", "applied food", "dietary expenses", "dietary allowance"],
    totalApplied: ["total applied", "total amount", "grand total", "total", "net amount", "total ta"],
  };

  for (let rowNum = 1; rowNum <= Math.min(25, worksheet.rowCount); rowNum++) {
    const row = worksheet.getRow(rowNum);
    let matchCount = 0;

    row.eachCell({ includeEmpty: false }, (cell, colNum) => {
      const text = getCellText(cell).toLowerCase().trim();
      if (!text || text.length > 60) return;

      for (const [key, keywords] of Object.entries(kw) as [keyof ColumnMap, string[]][]) {
        if (colMap[key] !== undefined) continue;
        if (keywords.some((k) => text === k || text.includes(k))) {
          colMap[key] = colNum;
          matchCount++;
        }
      }
    });

    if (matchCount >= 2) headerRow = rowNum;
  }

  return { colMap, headerRow };
}

// Read sheet names using SheetJS (supports all formats)
function getSheetNamesXLSX(filePath: string): string[] {
  try {
    const wb = XLSX.readFile(filePath, { bookSheets: true });
    return wb.SheetNames ?? [];
  } catch {
    return [];
  }
}

// Read workbook with ExcelJS, fallback to SheetJS for unsupported formats
async function readWorkbookExcelJS(filePath: string): Promise<ExcelJS.Workbook | null> {
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filePath);
    return wb;
  } catch {
    return null;
  }
}

// Extract data from XLSX workbook (SheetJS) into a standard row format
interface XLSXRowData {
  sheetName: string;
  rows: Record<string, string | number | null>[][];
  headers: string[];
}

function extractXLSXData(filePath: string): XLSXRowData[] {
  const wb = XLSX.readFile(filePath, { cellDates: true, raw: false });
  return wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const rows: string[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", blankrows: false });
    return { sheetName: name, rows, headers: rows[0] ?? [] } as any;
  });
}

// ────────────────────────────────────────────────
// POST /sheets/scan
// ────────────────────────────────────────────────

router.post("/sheets/scan", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }
  const filePath = req.file.path;

  try {
    // Try ExcelJS first, fall back to SheetJS
    const wb = await readWorkbookExcelJS(filePath);
    const sheetNames = wb
      ? wb.worksheets.map((ws) => ws.name)
      : getSheetNamesXLSX(filePath);

    res.json({ sheetNames });
  } catch (err) {
    req.log.error({ err }, "Failed to scan sheet");
    res.status(500).json({ error: "Failed to read Excel file. Please make sure it is a valid spreadsheet." });
  } finally {
    fs.unlink(filePath, () => {});
  }
});

// ────────────────────────────────────────────────
// POST /sheets/analyze
// ────────────────────────────────────────────────

router.post("/sheets/analyze", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }
  const filePath = req.file.path;

  try {
    const sheetNames: string[] = [];
    const extractedRoutes: Array<{ from: string; to: string; distance: number; formula: string | null }> = [];
    const seen = new Set<string>();

    // Try ExcelJS first
    const wb = await readWorkbookExcelJS(filePath);

    if (wb) {
      // ExcelJS path
      for (const worksheet of wb.worksheets) {
        sheetNames.push(worksheet.name);
        const { colMap, headerRow } = detectColumns(worksheet);
        if (colMap.from === undefined || colMap.to === undefined) continue;

        worksheet.eachRow({ includeEmpty: false }, (row, rowNum) => {
          if (rowNum <= headerRow) return;

          const fromCell = row.getCell(colMap.from!);
          const toCell = row.getCell(colMap.to!);

          if (isYellowCell(fromCell.fill) || isYellowCell(toCell.fill)) return;

          const fromText = getCellText(fromCell).trim();
          const toText = getCellText(toCell).trim();

          if (!fromText || !toText || fromText.length < 2 || toText.length < 2) return;
          if (["from", "to", "date", "mode", "sl", "sr", "no", "place"].includes(fromText.toLowerCase())) return;

          let distance = 0;
          let formula: string | null = null;

          if (colMap.distance !== undefined) {
            const distCell = row.getCell(colMap.distance);
            const num = getCellNumber(distCell);
            if (num !== null) distance = num;
            const dv = distCell.value;
            if (dv && typeof dv === "object" && "formula" in dv)
              formula = String((dv as ExcelJS.CellFormulaValue).formula);
          }

          if (distance <= 0) return;

          const key = `${fromText.toLowerCase()}→${toText.toLowerCase()}`;
          if (seen.has(key)) return;
          seen.add(key);

          extractedRoutes.push({ from: fromText, to: toText, distance, formula });
        });
      }
    } else {
      // SheetJS fallback
      req.log.warn("ExcelJS failed — using SheetJS fallback for analysis");
      const xlsxData = extractXLSXData(filePath);

      const fromKw = ["from", "departure", "origin", "place of departure"];
      const toKw = ["to", "destination", "arrival", "place of arrival"];
      const distKw = ["distance", "km", "kms", "dist"];

      for (const sheet of xlsxData) {
        sheetNames.push(sheet.sheetName);
        const rawRows: string[][] = sheet.rows as any;
        if (rawRows.length < 2) continue;

        // Find header row
        let fromCol = -1, toCol = -1, distCol = -1, headerIdx = 0;
        for (let ri = 0; ri < Math.min(20, rawRows.length); ri++) {
          const row = rawRows[ri].map((c: any) => String(c ?? "").toLowerCase().trim());
          const f = row.findIndex((c: string) => fromKw.some((k) => c.includes(k)));
          const t = row.findIndex((c: string) => toKw.some((k) => c.includes(k)));
          const d = row.findIndex((c: string) => distKw.some((k) => c.includes(k)));
          if (f >= 0 && t >= 0) { fromCol = f; toCol = t; distCol = d; headerIdx = ri; break; }
        }
        if (fromCol < 0 || toCol < 0) continue;

        for (let ri = headerIdx + 1; ri < rawRows.length; ri++) {
          const row = rawRows[ri];
          const fromText = String(row[fromCol] ?? "").trim();
          const toText = String(row[toCol] ?? "").trim();
          if (!fromText || !toText || fromText.length < 2 || toText.length < 2) continue;
          if (["from", "to", "date", "mode"].includes(fromText.toLowerCase())) continue;

          let distance = 0;
          if (distCol >= 0) {
            const d = parseFloat(String(row[distCol] ?? ""));
            if (!isNaN(d)) distance = d;
          }
          if (distance <= 0) continue;

          const key = `${fromText.toLowerCase()}→${toText.toLowerCase()}`;
          if (seen.has(key)) continue;
          seen.add(key);
          extractedRoutes.push({ from: fromText, to: toText, distance, formula: null });
        }
      }
    }

    // Save new routes to MongoDB
    let routesSaved = 0;
    const savedRoutes = [];

    if (isMongoConnected()) {
      for (const route of extractedRoutes) {
        const existing = await RouteModel.findOne({
          from: { $regex: `^${route.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
          to: { $regex: `^${route.to.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
        }).lean();

        if (!existing) {
          const saved = await RouteModel.create(route);
          savedRoutes.push(saved.toObject());
          routesSaved++;
        } else {
          savedRoutes.push(existing);
        }
      }
    }

    res.json({
      routesFound: extractedRoutes.length,
      routesSaved,
      sheetNames,
      message: `Analyzed ${sheetNames.length} sheet(s). Found ${extractedRoutes.length} routes${isMongoConnected() ? `, saved ${routesSaved} new` : " (connect MongoDB to save)"}.`,
      routes: savedRoutes.map((r: any) => ({
        id: r._id?.toString() ?? "",
        from: r.from,
        to: r.to,
        distance: r.distance,
        formula: r.formula ?? null,
        notes: r.notes ?? null,
        lodgingRate: r.lodgingRate ?? null,
        dietaryRate: r.dietaryRate ?? null,
        usageCount: r.usageCount ?? 0,
        createdAt: r.createdAt?.toISOString() ?? new Date().toISOString(),
      })),
    });
  } catch (err) {
    req.log.error({ err }, "Error analyzing sheet");
    res.status(500).json({ error: `Failed to analyze sheet: ${(err as Error).message}` });
  } finally {
    fs.unlink(filePath, () => {});
  }
});

// ────────────────────────────────────────────────
// GET /sheets/history
// ────────────────────────────────────────────────

router.get("/sheets/history", async (_req, res): Promise<void> => {
  if (!isMongoConnected()) { res.json([]); return; }
  const history = await GenerationHistoryModel.find().sort({ createdAt: -1 }).limit(50).lean();
  res.json(history.map(historyToJson));
});

// ────────────────────────────────────────────────
// GET /sheets/download/:filename
// ────────────────────────────────────────────────

router.get("/sheets/download/:filename", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.filename) ? req.params.filename[0] : req.params.filename;
  const filename = path.basename(raw);
  const filePath = path.join(GENERATED_DIR, filename);

  if (!fs.existsSync(filePath)) { res.status(404).json({ error: "File not found" }); return; }
  res.download(filePath, filename);
});

// ────────────────────────────────────────────────
// POST /sheets/generate
// ────────────────────────────────────────────────

interface TravelEntry {
  date: string;
  from: string;
  to: string;
  mode: "Bike" | "Car" | "Train" | "Bus";
  distance?: number;
  appliedLodging?: number;
  appliedDietary?: number;
}

router.post("/sheets/generate", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) { res.status(400).json({ error: "No template file uploaded" }); return; }
  const filePath = req.file.path;

  try {
    let entries: TravelEntry[] = [];
    const targetSheet: string | undefined = req.body.targetSheet || undefined;

    if (req.body.entries) {
      try { entries = JSON.parse(req.body.entries); }
      catch { res.status(400).json({ error: "Invalid entries JSON" }); return; }
    }
    if (!entries.length) { res.status(400).json({ error: "No travel entries provided" }); return; }

    // Load settings (defaults)
    let settings = await (isMongoConnected() ? SettingsModel.findOne().lean() : null);
    const defaultRates = { bikeRate: 4, carRate: 10, trainRate: 2, busRate: 2, dailyLodging: 0, dailyDietary: 0 };
    const s = settings ?? defaultRates;

    const kmRates: Record<string, number> = {
      Bike: s.bikeRate, Car: s.carRate, Train: s.trainRate, Bus: s.busRate,
    };

    // Enrich entries — use per-route lodging/dietary if available, else settings default
    const enriched = await Promise.all(
      entries.map(async (entry) => {
        let distance = entry.distance ?? 0;
        let lodgingRate = s.dailyLodging;
        let dietaryRate = s.dailyDietary;

        if (isMongoConnected()) {
          const escFrom = entry.from.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const escTo = entry.to.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

          const route = await RouteModel.findOne({
            from: { $regex: `^${escFrom}$`, $options: "i" },
            to: { $regex: `^${escTo}$`, $options: "i" },
          }).lean();

          if (route) {
            if (!distance) distance = route.distance;
            // Per-route overrides take priority
            if (route.lodgingRate !== null && route.lodgingRate !== undefined) lodgingRate = route.lodgingRate;
            if (route.dietaryRate !== null && route.dietaryRate !== undefined) dietaryRate = route.dietaryRate;
            await RouteModel.findByIdAndUpdate(route._id, { $inc: { usageCount: 1 } });
          }
        }

        // If entry explicitly has lodging/dietary set (user-entered), use those
        const appliedLodging = entry.appliedLodging !== undefined ? entry.appliedLodging : lodgingRate;
        const appliedDietary = entry.appliedDietary !== undefined ? entry.appliedDietary : dietaryRate;
        const rate = kmRates[entry.mode] ?? 4;
        const appliedTA = distance * rate;
        const totalApplied = appliedTA + appliedLodging + appliedDietary;

        return { ...entry, distance, rate, appliedTA, appliedLodging, appliedDietary, totalApplied };
      })
    );

    const totalTA = enriched.reduce((s, e) => s + e.appliedTA, 0);
    const totalLodging = enriched.reduce((s, e) => s + e.appliedLodging, 0);
    const totalDietary = enriched.reduce((s, e) => s + e.appliedDietary, 0);
    const totalAmount = totalTA + totalLodging + totalDietary;

    // Try ExcelJS for read+write (preserves formatting)
    let outputFilename = `TADA_${uuidv4().substring(0, 8)}.xlsx`;
    let outputPath = path.join(GENERATED_DIR, outputFilename);
    let writeSuccess = false;

    const wb = await readWorkbookExcelJS(filePath);

    if (wb) {
      // ExcelJS path
      const worksheetsToFill = targetSheet
        ? (wb.getWorksheet(targetSheet) ? [wb.getWorksheet(targetSheet)!] : wb.worksheets)
        : wb.worksheets;

      for (const worksheet of worksheetsToFill) {
        const { colMap, headerRow } = detectColumns(worksheet);
        const hasUsefulCols = colMap.from !== undefined || colMap.to !== undefined || colMap.date !== undefined;
        if (!hasUsefulCols) continue;

        const firstDataRow = headerRow + 1;
        enriched.forEach((entry, idx) => {
          const row = worksheet.getRow(firstDataRow + idx);

          const setCell = (col: number | undefined, value: string | number) => {
            if (col === undefined) return;
            const cell = row.getCell(col);
            if (isYellowCell(cell.fill)) return;
            cell.value = value;
          };

          setCell(colMap.date, entry.date || "");
          setCell(colMap.from, entry.from);
          setCell(colMap.to, entry.to);
          setCell(colMap.mode, entry.mode);
          setCell(colMap.distance, entry.distance || 0);
          setCell(colMap.rate, entry.rate || 0);
          setCell(colMap.appliedTA, entry.appliedTA || 0);
          setCell(colMap.appliedLodging, entry.appliedLodging || 0);
          setCell(colMap.appliedDietary, entry.appliedDietary || 0);
          setCell(colMap.totalApplied, entry.totalApplied || 0);
          row.commit();
        });
      }

      await wb.xlsx.writeFile(outputPath);
      writeSuccess = true;
    }

    if (!writeSuccess) {
      // SheetJS fallback — generate a new workbook with data
      req.log.warn("ExcelJS failed — generating plain xlsx with SheetJS");
      const rows = [
        ["Date", "From", "To", "Mode", "Distance (KM)", "Rate (₹/km)", "Applied TA (₹)", "Applied Lodging (₹)", "Applied Dietary (₹)", "Total Applied (₹)"],
        ...enriched.map((e) => [e.date, e.from, e.to, e.mode, e.distance, e.rate, e.appliedTA, e.appliedLodging, e.appliedDietary, e.totalApplied]),
        [],
        ["", "", "", "", "", "TOTALS", totalTA, totalLodging, totalDietary, totalAmount],
      ];
      const newWb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(newWb, ws, targetSheet || "TADA");
      XLSX.writeFile(newWb, outputPath);
      writeSuccess = true;
    }

    if (isMongoConnected()) {
      await GenerationHistoryModel.create({
        filename: outputFilename,
        entriesCount: enriched.length,
        totalTA,
        totalLodging,
        totalDietary,
        totalAmount,
        targetSheet: targetSheet ?? null,
      });
    }

    res.json({
      filename: outputFilename,
      downloadUrl: `/api/sheets/download/${outputFilename}`,
      entriesProcessed: enriched.length,
      totalTA,
      totalLodging,
      totalDietary,
      totalAmount,
      targetSheet: targetSheet ?? null,
      message: `Generated sheet with ${enriched.length} entries. Total: ₹${totalAmount.toFixed(2)}`,
    });
  } catch (err) {
    req.log.error({ err }, "Error generating sheet");
    res.status(500).json({ error: `Failed to generate sheet: ${(err as Error).message}` });
  } finally {
    fs.unlink(filePath, () => {});
  }
});

export default router;
