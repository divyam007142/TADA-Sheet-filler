import { Router, type IRouter } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import ExcelJS from "exceljs";
import { v4 as uuidv4 } from "uuid";
import { db, routesTable, generationHistoryTable, settingsTable } from "@workspace/db";
import { eq, ilike, and, desc } from "drizzle-orm";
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
    if (ext === ".xlsx" || ext === ".xls") {
      cb(null, true);
    } else {
      cb(new Error("Only Excel files (.xlsx, .xls) are allowed"));
    }
  },
  limits: { fileSize: 20 * 1024 * 1024 },
});

const router: IRouter = Router();

// Detect yellow cells (office-use columns to skip)
function isYellowCell(fill: ExcelJS.Fill | undefined): boolean {
  if (!fill) return false;
  if (fill.type === "pattern" && fill.fgColor) {
    const color = fill.fgColor;
    if (color.argb) {
      const argb = color.argb.toUpperCase();
      // Yellow variants: FFFFFF00, FFFFC000, FFFFFF99, FFFFFFCC, FFE6B800, FFFFE066, FFFFD700, FFFFED00
      const yellowPatterns = ["FFFF", "FFF0", "FFE6", "FFD7", "FFE0"];
      const hex6 = argb.substring(2); // strip alpha
      const r = parseInt(hex6.substring(0, 2), 16);
      const g = parseInt(hex6.substring(2, 4), 16);
      const b = parseInt(hex6.substring(4, 6), 16);
      // Yellow: high R, high G, low B
      if (r > 180 && g > 180 && b < 100) return true;
      if (yellowPatterns.some((p) => argb.startsWith("FF" + p))) return true;
    }
  }
  return false;
}

// Extract text from a cell
function getCellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && "richText" in v) {
    return v.richText.map((r: { text: string }) => r.text).join("");
  }
  if (typeof v === "object" && "result" in v) {
    return String((v as ExcelJS.CellFormulaValue).result ?? "");
  }
  return String(v);
}

// Normalize location names for route key
function normalizeLocation(loc: string): string {
  return loc.trim().toLowerCase().replace(/\s+/g, " ");
}

function buildRouteKey(from: string, to: string): string {
  return `${normalizeLocation(from)}-${normalizeLocation(to)}`;
}

// Smart column detection
interface ColumnMap {
  from?: number;
  to?: number;
  distance?: number;
  mode?: number;
  rate?: number;
  appliedTA?: number;
  date?: number;
  formula?: number;
}

function detectColumns(worksheet: ExcelJS.Worksheet): ColumnMap {
  const colMap: ColumnMap = {};
  const fromKeywords = ["from", "departure", "origin", "place of departure", "from station"];
  const toKeywords = ["to", "destination", "arrival", "place of arrival", "to station"];
  const distanceKeywords = ["distance", "km", "kms", "kilometre", "kilometer", "dist"];
  const modeKeywords = ["mode", "conveyance", "travel by", "by", "vehicle"];
  const rateKeywords = ["rate", "per km", "rate/km", "fare"];
  const taKeywords = ["applied ta", "ta", "amount", "applied", "ta amount", "fare amount"];
  const dateKeywords = ["date", "dt", "day"];

  for (let rowNum = 1; rowNum <= Math.min(15, worksheet.rowCount); rowNum++) {
    const row = worksheet.getRow(rowNum);
    row.eachCell({ includeEmpty: false }, (cell, colNum) => {
      const text = getCellText(cell).toLowerCase().trim();
      if (!text) return;
      if (colMap.from === undefined && fromKeywords.some((k) => text.includes(k))) colMap.from = colNum;
      else if (colMap.to === undefined && toKeywords.some((k) => text.includes(k))) colMap.to = colNum;
      if (colMap.distance === undefined && distanceKeywords.some((k) => text.includes(k))) colMap.distance = colNum;
      if (colMap.mode === undefined && modeKeywords.some((k) => text.includes(k))) colMap.mode = colNum;
      if (colMap.rate === undefined && rateKeywords.some((k) => text.includes(k))) colMap.rate = colNum;
      if (colMap.appliedTA === undefined && taKeywords.some((k) => text === k || text.startsWith(k))) colMap.appliedTA = colNum;
      if (colMap.date === undefined && dateKeywords.some((k) => text.includes(k))) colMap.date = colNum;
    });
  }

  return colMap;
}

// GET /sheets/history
router.get("/sheets/history", async (_req, res): Promise<void> => {
  const history = await db
    .select()
    .from(generationHistoryTable)
    .orderBy(desc(generationHistoryTable.createdAt))
    .limit(50);
  res.json(history);
});

// GET /sheets/download/:filename
router.get("/sheets/download/:filename", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.filename) ? req.params.filename[0] : req.params.filename;
  const filename = path.basename(raw); // prevent path traversal
  const filePath = path.join(GENERATED_DIR, filename);

  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: "File not found" });
    return;
  }

  res.download(filePath, filename);
});

// POST /sheets/analyze — upload and scan an existing TADA sheet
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
      const colMap = detectColumns(worksheet);

      if (colMap.from === undefined || colMap.to === undefined) continue;

      worksheet.eachRow({ includeEmpty: false }, (row, rowNum) => {
        if (rowNum <= 15) return; // skip header rows

        const fromCell = colMap.from !== undefined ? row.getCell(colMap.from) : null;
        const toCell = colMap.to !== undefined ? row.getCell(colMap.to) : null;

        if (!fromCell || !toCell) return;

        // Skip yellow cells (office-use)
        if (isYellowCell(fromCell.fill) || isYellowCell(toCell.fill)) return;

        const fromText = getCellText(fromCell).trim();
        const toText = getCellText(toCell).trim();

        if (!fromText || !toText || fromText.length < 2 || toText.length < 2) return;

        // Skip rows that look like headers
        const looksLikeHeader = ["from", "to", "date", "mode", "sl", "sr", "no"].includes(fromText.toLowerCase());
        if (looksLikeHeader) return;

        let distance = 0;
        let formula: string | null = null;

        if (colMap.distance !== undefined) {
          const distCell = row.getCell(colMap.distance);
          const distVal = distCell.value;
          if (typeof distVal === "number") {
            distance = distVal;
          } else if (distVal !== null && distVal !== undefined) {
            const parsed = parseFloat(String(distVal));
            if (!isNaN(parsed)) distance = parsed;
          }
          // Check for formula
          if (distCell.value && typeof distCell.value === "object" && "formula" in distCell.value) {
            formula = String((distCell.value as ExcelJS.CellFormulaValue).formula);
          }
        }

        if (distance <= 0) return;

        const key = buildRouteKey(fromText, toText);
        if (seen.has(key)) return;
        seen.add(key);

        extractedRoutes.push({ from: fromText, to: toText, distance, formula });
      });
    }

    // Save to DB (upsert by from+to key)
    let routesSaved = 0;
    const savedRoutes = [];

    for (const route of extractedRoutes) {
      const existing = await db
        .select()
        .from(routesTable)
        .where(
          and(
            ilike(routesTable.from, route.from),
            ilike(routesTable.to, route.to)
          )
        )
        .limit(1);

      if (existing.length === 0) {
        const [saved] = await db
          .insert(routesTable)
          .values({
            from: route.from,
            to: route.to,
            distance: route.distance,
            formula: route.formula,
          })
          .returning();
        savedRoutes.push(saved);
        routesSaved++;
      } else {
        savedRoutes.push(existing[0]);
      }
    }

    res.json({
      routesFound: extractedRoutes.length,
      routesSaved,
      sheetNames,
      message: `Analyzed ${sheetNames.length} sheet(s). Found ${extractedRoutes.length} routes, saved ${routesSaved} new ones.`,
      routes: savedRoutes,
    });
  } catch (err) {
    logger.error({ err }, "Error analyzing sheet");
    res.status(500).json({ error: "Failed to analyze sheet" });
  } finally {
    fs.unlink(filePath, () => {});
  }
});

interface TravelEntry {
  date: string;
  from: string;
  to: string;
  mode: "Bike" | "Car" | "Train" | "Bus";
  distance?: number;
  rate?: number;
  appliedTA?: number;
}

// POST /sheets/generate — fill a blank TADA template with travel entries
router.post("/sheets/generate", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: "No template file uploaded" });
    return;
  }

  const filePath = req.file.path;

  try {
    let entries: TravelEntry[] = [];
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

    // Load settings for rates
    let settings = await db.select().from(settingsTable).limit(1).then((r) => r[0]);
    if (!settings) {
      await db.insert(settingsTable).values({ bikeRate: 4, carRate: 10, trainRate: 2, busRate: 2 });
      settings = await db.select().from(settingsTable).limit(1).then((r) => r[0]);
    }

    const rates: Record<string, number> = {
      Bike: settings.bikeRate,
      Car: settings.carRate,
      Train: settings.trainRate,
      Bus: settings.busRate,
    };

    // Enrich entries with distances from DB
    const enrichedEntries = await Promise.all(
      entries.map(async (entry) => {
        let distance = entry.distance ?? 0;
        let formula: string | null = null;

        if (!distance) {
          const route = await db
            .select()
            .from(routesTable)
            .where(
              and(
                ilike(routesTable.from, entry.from),
                ilike(routesTable.to, entry.to)
              )
            )
            .limit(1)
            .then((r) => r[0]);

          if (route) {
            distance = route.distance;
            formula = route.formula;
            // Increment usage count
            await db
              .update(routesTable)
              .set({ usageCount: route.usageCount + 1 })
              .where(eq(routesTable.id, route.id));
          }
        }

        const rate = rates[entry.mode] ?? 4;
        const appliedTA = distance * rate;

        return { ...entry, distance, rate, appliedTA, formula };
      })
    );

    // Read template workbook
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    const totalTA = enrichedEntries.reduce((sum, e) => sum + (e.appliedTA || 0), 0);

    // For each worksheet, detect columns and fill data
    for (const worksheet of workbook.worksheets) {
      const colMap = detectColumns(worksheet);
      if (colMap.from === undefined || colMap.to === undefined) continue;

      // Find the first data row (after headers)
      let firstDataRow = 1;
      for (let r = 1; r <= Math.min(20, worksheet.rowCount); r++) {
        const row = worksheet.getRow(r);
        let hasHeaderLike = false;
        row.eachCell({ includeEmpty: false }, (cell) => {
          const t = getCellText(cell).toLowerCase();
          if (t === "from" || t === "date" || t === "sl no" || t === "sr no") hasHeaderLike = true;
        });
        if (hasHeaderLike) { firstDataRow = r + 1; break; }
      }

      enrichedEntries.forEach((entry, idx) => {
        const rowNum = firstDataRow + idx;
        const row = worksheet.getRow(rowNum);

        const setCell = (colIdx: number | undefined, value: string | number | null) => {
          if (colIdx === undefined || value === null) return;
          const cell = row.getCell(colIdx);
          // Skip yellow (office-use) cells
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

        row.commit();
      });
    }

    // Save generated file
    const outputFilename = `TADA_${uuidv4().substring(0, 8)}.xlsx`;
    const outputPath = path.join(GENERATED_DIR, outputFilename);
    await workbook.xlsx.writeFile(outputPath);

    // Save to history
    await db.insert(generationHistoryTable).values({
      filename: outputFilename,
      entriesCount: enrichedEntries.length,
      totalTA,
    });

    res.json({
      filename: outputFilename,
      downloadUrl: `/api/sheets/download/${outputFilename}`,
      entriesProcessed: enrichedEntries.length,
      totalTA,
      message: `Generated sheet with ${enrichedEntries.length} entries. Total TA: ₹${totalTA.toFixed(2)}`,
    });
  } catch (err) {
    logger.error({ err }, "Error generating sheet");
    res.status(500).json({ error: "Failed to generate sheet" });
  } finally {
    fs.unlink(filePath, () => {});
  }
});

export default router;
