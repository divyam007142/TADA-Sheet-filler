import { Router, type IRouter } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import ExcelJS from "exceljs";
import { v4 as uuidv4 } from "uuid";
import { RouteModel, routeToJson } from "../models/Route.js";
import { SettingsModel } from "../models/Settings.js";
import { GenerationHistoryModel, historyToJson } from "../models/GenerationHistory.js";
import { logger } from "../lib/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.join(__dirname, "../../uploads");
const GENERATED_DIR = path.join(__dirname, "../../generated");

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(GENERATED_DIR)) fs.mkdirSync(GENERATED_DIR, { recursive: true });

const upload = multer({
  dest: UPLOADS_DIR,
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === ".xlsx" || ext === ".xls") cb(null, true);
    else cb(new Error("Only Excel files (.xlsx, .xls) are allowed"));
  },
  limits: { fileSize: 20 * 1024 * 1024 },
});

const router: IRouter = Router();

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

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

  const kw = {
    date: ["date", "dt", "day", "dated"],
    from: ["from", "departure", "origin", "place of departure", "from station", "from place"],
    to: ["to", "destination", "arrival", "place of arrival", "to station", "to place"],
    mode: ["mode", "conveyance", "travel by", "by", "vehicle", "mode of travel"],
    distance: ["distance", "km", "kms", "kilometre", "kilometer", "dist", "km travelled"],
    rate: ["rate", "per km", "rate/km", "fare", "rate per km"],
    appliedTA: ["applied ta", "applied t.a", "ta amount", "ta", "travel allowance", "fare amount", "amount", "applied amount"],
    appliedLodging: ["applied lodging", "lodging", "hotel", "accommodation", "applied hotel", "lodge", "lodging charges", "applied da lodging"],
    appliedDietary: ["applied dietary", "dietary", "food", "meal", "diet", "da", "daily allowance", "applied da dietary", "applied food"],
    totalApplied: ["total applied", "total amount", "grand total", "total", "net amount", "total ta"],
  };

  for (let rowNum = 1; rowNum <= Math.min(20, worksheet.rowCount); rowNum++) {
    const row = worksheet.getRow(rowNum);
    let matchCount = 0;

    row.eachCell({ includeEmpty: false }, (cell, colNum) => {
      const text = getCellText(cell).toLowerCase().trim();
      if (!text) return;

      for (const [key, keywords] of Object.entries(kw)) {
        if ((colMap as Record<string, number | undefined>)[key] !== undefined) continue;
        if (keywords.some((k) => text === k || text.includes(k))) {
          (colMap as Record<string, number | undefined>)[key] = colNum;
          matchCount++;
        }
      }
    });

    if (matchCount >= 2) headerRow = rowNum;
  }

  return { colMap, headerRow };
}

// ──────────────────────────────────────────────
// POST /sheets/scan — get sheet names from uploaded file
// ──────────────────────────────────────────────

router.post("/sheets/scan", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }
  const filePath = req.file.path;
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const sheetNames = workbook.worksheets.map((ws) => ws.name);
    res.json({ sheetNames });
  } catch (err) {
    req.log.error({ err }, "Failed to scan sheet");
    res.status(500).json({ error: "Failed to read Excel file" });
  } finally {
    fs.unlink(filePath, () => {});
  }
});

// ──────────────────────────────────────────────
// POST /sheets/analyze — learn routes from existing filled sheet
// ──────────────────────────────────────────────

router.post("/sheets/analyze", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }
  const filePath = req.file.path;

  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    const sheetNames: string[] = [];
    const extractedRoutes: Array<{ from: string; to: string; distance: number; formula: string | null }> = [];
    const seen = new Set<string>();

    for (const worksheet of workbook.worksheets) {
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
        const headerWords = ["from", "to", "date", "mode", "sl", "sr", "no", "place"];
        if (headerWords.includes(fromText.toLowerCase())) return;

        let distance = 0;
        let formula: string | null = null;

        if (colMap.distance !== undefined) {
          const distCell = row.getCell(colMap.distance);
          const num = getCellNumber(distCell);
          if (num !== null) distance = num;
          const dv = distCell.value;
          if (dv && typeof dv === "object" && "formula" in dv) {
            formula = String((dv as ExcelJS.CellFormulaValue).formula);
          }
        }

        if (distance <= 0) return;

        const key = `${fromText.toLowerCase()}→${toText.toLowerCase()}`;
        if (seen.has(key)) return;
        seen.add(key);

        extractedRoutes.push({ from: fromText, to: toText, distance, formula });
      });
    }

    let routesSaved = 0;
    const savedRoutes = [];

    for (const route of extractedRoutes) {
      const existing = await RouteModel.findOne({
        from: { $regex: `^${route.from}$`, $options: "i" },
        to: { $regex: `^${route.to}$`, $options: "i" },
      }).lean();

      if (!existing) {
        const saved = await RouteModel.create(route);
        savedRoutes.push(routeToJson(saved.toObject()));
        routesSaved++;
      } else {
        savedRoutes.push(routeToJson(existing));
      }
    }

    res.json({
      routesFound: extractedRoutes.length,
      routesSaved,
      sheetNames,
      message: `Analyzed ${sheetNames.length} sheet(s). Found ${extractedRoutes.length} routes, saved ${routesSaved} new.`,
      routes: savedRoutes,
    });
  } catch (err) {
    req.log.error({ err }, "Error analyzing sheet");
    res.status(500).json({ error: "Failed to analyze sheet" });
  } finally {
    fs.unlink(filePath, () => {});
  }
});

// ──────────────────────────────────────────────
// GET /sheets/history
// ──────────────────────────────────────────────

router.get("/sheets/history", async (_req, res): Promise<void> => {
  const history = await GenerationHistoryModel.find().sort({ createdAt: -1 }).limit(50).lean();
  res.json(history.map(historyToJson));
});

// ──────────────────────────────────────────────
// GET /sheets/download/:filename
// ──────────────────────────────────────────────

router.get("/sheets/download/:filename", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.filename) ? req.params.filename[0] : req.params.filename;
  const filename = path.basename(raw);
  const filePath = path.join(GENERATED_DIR, filename);

  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: "File not found" });
    return;
  }
  res.download(filePath, filename);
});

// ──────────────────────────────────────────────
// POST /sheets/generate — fill blank TADA template
// ──────────────────────────────────────────────

interface TravelEntry {
  date: string;
  from: string;
  to: string;
  mode: "Bike" | "Car" | "Train" | "Bus";
  distance?: number;
}

router.post("/sheets/generate", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: "No template file uploaded" });
    return;
  }
  const filePath = req.file.path;

  try {
    let entries: TravelEntry[] = [];
    const targetSheet: string | undefined = req.body.targetSheet || undefined;

    if (req.body.entries) {
      try {
        entries = JSON.parse(req.body.entries);
      } catch {
        res.status(400).json({ error: "Invalid entries JSON" });
        return;
      }
    }

    if (!entries.length) {
      res.status(400).json({ error: "No travel entries provided" });
      return;
    }

    // Load settings
    let settings = await SettingsModel.findOne().lean();
    if (!settings) {
      const created = await SettingsModel.create({ bikeRate: 4, carRate: 10, trainRate: 2, busRate: 2, dailyLodging: 0, dailyDietary: 0 });
      settings = created.toObject();
    }

    const rates: Record<string, number> = {
      Bike: settings.bikeRate,
      Car: settings.carRate,
      Train: settings.trainRate,
      Bus: settings.busRate,
    };
    const dailyLodging = settings.dailyLodging ?? 0;
    const dailyDietary = settings.dailyDietary ?? 0;

    // Enrich entries with route data
    const enrichedEntries = await Promise.all(
      entries.map(async (entry) => {
        let distance = entry.distance ?? 0;
        let formula: string | null = null;

        if (!distance) {
          const route = await RouteModel.findOne({
            from: { $regex: `^${entry.from.trim()}$`, $options: "i" },
            to: { $regex: `^${entry.to.trim()}$`, $options: "i" },
          }).lean();

          if (route) {
            distance = route.distance;
            formula = route.formula;
            await RouteModel.findByIdAndUpdate(route._id, { $inc: { usageCount: 1 } });
          }
        }

        const rate = rates[entry.mode] ?? 4;
        const appliedTA = distance * rate;
        const appliedLodging = dailyLodging;
        const appliedDietary = dailyDietary;
        const totalApplied = appliedTA + appliedLodging + appliedDietary;

        return { ...entry, distance, rate, formula, appliedTA, appliedLodging, appliedDietary, totalApplied };
      })
    );

    // Load workbook
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    const totalTA = enrichedEntries.reduce((s, e) => s + e.appliedTA, 0);
    const totalLodging = enrichedEntries.reduce((s, e) => s + e.appliedLodging, 0);
    const totalDietary = enrichedEntries.reduce((s, e) => s + e.appliedDietary, 0);
    const totalAmount = totalTA + totalLodging + totalDietary;

    // Pick target worksheet
    let worksheetsToFill: ExcelJS.Worksheet[];
    if (targetSheet) {
      const ws = workbook.getWorksheet(targetSheet);
      worksheetsToFill = ws ? [ws] : workbook.worksheets;
    } else {
      worksheetsToFill = workbook.worksheets;
    }

    for (const worksheet of worksheetsToFill) {
      const { colMap, headerRow } = detectColumns(worksheet);
      if (colMap.from === undefined && colMap.to === undefined && colMap.date === undefined) continue;

      const firstDataRow = headerRow + 1;

      enrichedEntries.forEach((entry, idx) => {
        const rowNum = firstDataRow + idx;
        const row = worksheet.getRow(rowNum);

        const setCell = (colIdx: number | undefined, value: string | number) => {
          if (colIdx === undefined) return;
          const cell = row.getCell(colIdx);
          if (isYellowCell(cell.fill)) return; // never touch yellow/office-use cells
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

    const outputFilename = `TADA_${uuidv4().substring(0, 8)}.xlsx`;
    const outputPath = path.join(GENERATED_DIR, outputFilename);
    await workbook.xlsx.writeFile(outputPath);

    await GenerationHistoryModel.create({
      filename: outputFilename,
      entriesCount: enrichedEntries.length,
      totalTA,
      totalLodging,
      totalDietary,
      totalAmount,
      targetSheet: targetSheet ?? null,
    });

    res.json({
      filename: outputFilename,
      downloadUrl: `/api/sheets/download/${outputFilename}`,
      entriesProcessed: enrichedEntries.length,
      totalTA,
      totalLodging,
      totalDietary,
      totalAmount,
      targetSheet: targetSheet ?? null,
      message: `Generated sheet with ${enrichedEntries.length} entries. Total: ₹${totalAmount.toFixed(2)}`,
    });
  } catch (err) {
    req.log.error({ err }, "Error generating sheet");
    res.status(500).json({ error: "Failed to generate sheet" });
  } finally {
    fs.unlink(filePath, () => {});
  }
});

export default router;
