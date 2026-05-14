import { useState, useRef } from "react";
import { useListRoutes } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, Trash2, Download, FileSpreadsheet, ScanLine, CheckCircle2, AlertCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetStatsQueryKey, getListGenerationHistoryQueryKey } from "@workspace/api-client-react";
import { formatCurrency } from "@/lib/format";

type TravelEntry = {
  id: string;
  date: string;
  from: string;
  to: string;
  mode: string;
  distance: number;
  rate: number;
  appliedTA: number;
  appliedLodging: number;
  appliedDietary: number;
  totalApplied: number;
  routeKnown: boolean;
};

const RATES: Record<string, number> = { Bike: 4, Car: 10, Train: 2, Bus: 2 };

export default function Generate() {
  const [file, setFile] = useState<File | null>(null);
  const [scannedSheets, setScannedSheets] = useState<string[]>([]);
  const [targetSheet, setTargetSheet] = useState<string>("");
  const [scanning, setScanning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<TravelEntry[]>([]);
  const [generatePending, setGeneratePending] = useState(false);
  const [generateResult, setGenerateResult] = useState<{ downloadUrl: string; message: string; targetSheet?: string | null } | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { data: routes } = useListRoutes();

  const handleFileSelect = async (selectedFile: File) => {
    setFile(selectedFile);
    setScannedSheets([]);
    setTargetSheet("");
    setGenerateResult(null);
    setGenerateError(null);
    setScanning(true);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res = await fetch("/api/sheets/scan", { method: "POST", body: formData });
      if (res.ok) {
        const data = await res.json();
        const names: string[] = data.sheetNames || [];
        setScannedSheets(names);
        if (names.length === 1) setTargetSheet(names[0]);
      }
    } catch {
      // scan failed — user can still generate without targeting a specific sheet
    } finally {
      setScanning(false);
    }
  };

  const lookupRoute = (from: string, to: string) => {
    if (!routes) return null;
    return (
      routes.find(
        (r) =>
          (r.from.toLowerCase() === from.toLowerCase() && r.to.toLowerCase() === to.toLowerCase()) ||
          (r.to.toLowerCase() === from.toLowerCase() && r.from.toLowerCase() === to.toLowerCase())
      ) ?? null
    );
  };

  const recalc = (e: TravelEntry, overrides?: Partial<TravelEntry>): TravelEntry => {
    const merged = { ...e, ...overrides };
    const rate = RATES[merged.mode] ?? 4;
    const appliedTA = merged.distance * rate;
    return { ...merged, rate, appliedTA, totalApplied: appliedTA + merged.appliedLodging + merged.appliedDietary };
  };

  const handleAddEntry = () => {
    setEntries([
      ...entries,
      { id: Math.random().toString(36).slice(2), date: "", from: "", to: "", mode: "Bike", distance: 0, rate: 4, appliedTA: 0, appliedLodging: 0, appliedDietary: 0, totalApplied: 0, routeKnown: false },
    ]);
  };

  const handleUpdate = (id: string, field: keyof TravelEntry, value: string | number) => {
    setEntries(
      entries.map((e) => {
        if (e.id !== id) return e;
        if (field === "from" || field === "to") {
          const from = field === "from" ? String(value) : e.from;
          const to = field === "to" ? String(value) : e.to;
          const updated = { ...e, [field]: value };
          if (from && to) {
            const route = lookupRoute(from, to);
            if (route) return recalc(updated, { distance: route.distance, routeKnown: true });
            return { ...updated, routeKnown: false };
          }
          return updated;
        }
        if (field === "mode") return recalc(e, { mode: String(value) });
        if (field === "distance") return recalc(e, { distance: Number(value) });
        if (field === "appliedLodging") {
          const lod = Number(value);
          return { ...e, appliedLodging: lod, totalApplied: e.appliedTA + lod + e.appliedDietary };
        }
        if (field === "appliedDietary") {
          const diet = Number(value);
          return { ...e, appliedDietary: diet, totalApplied: e.appliedTA + e.appliedLodging + diet };
        }
        return { ...e, [field]: value };
      })
    );
  };

  const handleGenerate = async () => {
    if (!file || entries.length === 0) return;
    setGeneratePending(true);
    setGenerateResult(null);
    setGenerateError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("entries", JSON.stringify(entries.map(({ id, routeKnown, ...rest }) => rest)));
      if (targetSheet) formData.append("targetSheet", targetSheet);

      const res = await fetch("/api/sheets/generate", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Generation failed");

      setGenerateResult(data);
      queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getListGenerationHistoryQueryKey() });
      window.open(data.downloadUrl, "_blank");
    } catch (err) {
      setGenerateError((err as Error).message || "Failed to generate sheet. Please check your file and try again.");
    } finally {
      setGeneratePending(false);
    }
  };

  const totalTA = entries.reduce((s, e) => s + e.appliedTA, 0);
  const totalLodging = entries.reduce((s, e) => s + e.appliedLodging, 0);
  const totalDietary = entries.reduce((s, e) => s + e.appliedDietary, 0);
  const totalAmount = totalTA + totalLodging + totalDietary;
  const unknownRoutes = entries.filter((e) => e.from && e.to && !e.routeKnown);

  return (
    <div className="space-y-6">
      {/* Step 1: Upload Template */}
      <Card>
        <CardHeader>
          <CardTitle>Step 1 — Upload Template</CardTitle>
          <CardDescription>Upload your blank monthly TADA Excel template. All month sheet tabs will be detected automatically.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <input type="file" ref={fileInputRef} onChange={(e) => e.target.files && handleFileSelect(e.target.files[0])} className="hidden" accept=".xlsx,.xls" data-testid="input-template-file" />
          <div
            className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${file ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}
            onClick={() => fileInputRef.current?.click()}
            data-testid="dropzone-template"
          >
            {file ? (
              <div className="flex items-center justify-center gap-3">
                <FileSpreadsheet className="h-6 w-6 text-primary" />
                <div className="text-left">
                  <p className="text-sm font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</p>
                </div>
                {scanning && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground ml-2" />}
              </div>
            ) : (
              <div className="space-y-2">
                <ScanLine className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-medium">Click to upload TADA template</p>
                <p className="text-xs text-muted-foreground">.xlsx or .xls — month sheets detected automatically</p>
              </div>
            )}
          </div>

          {/* Month sheet selector */}
          {scannedSheets.length > 0 && (
            <div className="space-y-2">
              <label className="text-sm font-medium">Select Month Sheet to Fill</label>
              <p className="text-xs text-muted-foreground">Found {scannedSheets.length} sheet(s) — pick which month to fill (e.g. 092025, 102025)</p>
              <div className="flex flex-wrap gap-2">
                {scannedSheets.map((name) => (
                  <button
                    key={name}
                    onClick={() => setTargetSheet(name)}
                    data-testid={`sheet-tab-${name}`}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ${
                      targetSheet === name
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background border-border hover:border-primary/50 hover:bg-primary/5"
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {targetSheet && (
                <p className="text-xs text-green-600 font-medium flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" /> Filling sheet: <strong className="ml-0.5">{targetSheet}</strong>
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 2: Travel Entries */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Step 2 — Travel Entries</CardTitle>
            <CardDescription>Enter date, from, to, mode — KM and amounts fill automatically from the route database</CardDescription>
          </div>
          <Button onClick={handleAddEntry} size="sm" data-testid="button-add-entry">
            <Plus className="mr-2 h-4 w-4" /> Add Entry
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {unknownRoutes.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                {unknownRoutes.length} unknown route(s): {unknownRoutes.map((e) => `${e.from} → ${e.to}`).join(", ")}. Enter KM manually or add to Route Database first.
              </span>
            </div>
          )}

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Date</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead className="w-24">Mode</TableHead>
                  <TableHead className="w-20 text-right">KM</TableHead>
                  <TableHead className="w-16 text-right">Rate</TableHead>
                  <TableHead className="w-28 text-right">Applied TA</TableHead>
                  <TableHead className="w-28 text-right">Lodging</TableHead>
                  <TableHead className="w-28 text-right">Dietary</TableHead>
                  <TableHead className="w-28 text-right">Total</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <TableRow key={entry.id} data-testid={`row-entry-${entry.id}`}>
                    <TableCell>
                      <Input type="date" value={entry.date} onChange={(e) => handleUpdate(entry.id, "date", e.target.value)} className="w-32" data-testid={`input-date-${entry.id}`} />
                    </TableCell>
                    <TableCell>
                      <Input placeholder="Bhagalpur" value={entry.from} onChange={(e) => handleUpdate(entry.id, "from", e.target.value)} data-testid={`input-from-${entry.id}`} />
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <Input placeholder="Sabour" value={entry.to} onChange={(e) => handleUpdate(entry.id, "to", e.target.value)} data-testid={`input-to-${entry.id}`} />
                        {entry.from && entry.to && (
                          <Badge variant={entry.routeKnown ? "default" : "secondary"} className="text-[10px] px-1 py-0">
                            {entry.routeKnown ? "Known" : "Unknown — enter KM"}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Select value={entry.mode} onValueChange={(v) => handleUpdate(entry.id, "mode", v)}>
                        <SelectTrigger data-testid={`select-mode-${entry.id}`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Bike">Bike</SelectItem>
                          <SelectItem value="Car">Car</SelectItem>
                          <SelectItem value="Train">Train</SelectItem>
                          <SelectItem value="Bus">Bus</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-right">
                      <Input type="number" value={entry.distance || ""} onChange={(e) => handleUpdate(entry.id, "distance", Number(e.target.value))} className="w-20 text-right" data-testid={`input-distance-${entry.id}`} />
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="text-sm text-muted-foreground">₹{entry.rate}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <span className={`text-sm font-medium ${entry.appliedTA > 0 ? "text-blue-600" : "text-muted-foreground"}`}>
                        {entry.appliedTA > 0 ? formatCurrency(entry.appliedTA) : "—"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Input type="number" value={entry.appliedLodging || ""} onChange={(e) => handleUpdate(entry.id, "appliedLodging", Number(e.target.value))} placeholder="0" className="w-24 text-right" data-testid={`input-lodging-${entry.id}`} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Input type="number" value={entry.appliedDietary || ""} onChange={(e) => handleUpdate(entry.id, "appliedDietary", Number(e.target.value))} placeholder="0" className="w-24 text-right" data-testid={`input-dietary-${entry.id}`} />
                    </TableCell>
                    <TableCell className="text-right">
                      <span className={`text-sm font-semibold ${entry.totalApplied > 0 ? "text-green-600" : "text-muted-foreground"}`}>
                        {entry.totalApplied > 0 ? formatCurrency(entry.totalApplied) : "—"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" onClick={() => setEntries(entries.filter((e) => e.id !== entry.id))} data-testid={`button-remove-${entry.id}`}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {entries.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-10 text-muted-foreground">
                      No entries yet. Click "Add Entry" to begin.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          {/* Totals */}
          {entries.length > 0 && (
            <div className="border-t pt-4 flex justify-end">
              <div className="space-y-1 text-sm min-w-64">
                <div className="flex justify-between text-muted-foreground">
                  <span>Travel Allowance (TA)</span>
                  <span className="font-medium">{formatCurrency(totalTA)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Applied Lodging</span>
                  <span className="font-medium">{formatCurrency(totalLodging)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Applied Dietary</span>
                  <span className="font-medium">{formatCurrency(totalDietary)}</span>
                </div>
                <div className="flex justify-between font-semibold text-base border-t pt-2">
                  <span>Total Applied</span>
                  <span className="text-green-600">{formatCurrency(totalAmount)}</span>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <div className="text-xs text-muted-foreground">
              {!file && "Upload a template file to begin"}
              {file && !targetSheet && scannedSheets.length > 1 && "Select a month sheet above"}
            </div>
            <Button size="lg" disabled={!file || entries.length === 0 || generatePending} onClick={handleGenerate} data-testid="button-generate">
              {generatePending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              {generatePending ? "Generating…" : "Generate & Download"}
            </Button>
          </div>

          {generateResult && (
            <div className="rounded-md bg-green-50 p-4 border border-green-200 text-sm text-green-800">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">Sheet generated successfully</p>
                  <p className="mt-1">{generateResult.message}</p>
                  {generateResult.targetSheet && (
                    <p className="text-xs mt-1 opacity-80">Filled sheet tab: <strong>{generateResult.targetSheet}</strong></p>
                  )}
                </div>
              </div>
            </div>
          )}

          {generateError && (
            <div className="rounded-md bg-red-50 p-4 border border-red-200 text-sm text-red-800">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{generateError}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
