import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UploadCloud, FileSpreadsheet, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetStatsQueryKey, getListRoutesQueryKey } from "@workspace/api-client-react";
import type { AnalysisResult } from "@workspace/api-client-react";

export default function Analyze() {
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isPending, setIsPending] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setResult(null);
      setError(null);
    }
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setIsPending(true);
    setResult(null);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/sheets/analyze", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Analysis failed");
      setResult(data as AnalysisResult);
      queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getListRoutesQueryKey() });
    } catch (err) {
      setError((err as Error).message || "Failed to analyze file. Make sure it is a valid TADA sheet.");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Analyze TADA Sheet</CardTitle>
          <CardDescription>
            Upload a previously filled Excel sheet. We will extract all travel routes and save them to the database to auto-fill future sheets.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div
            className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors cursor-pointer ${
              file ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
            }`}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
              accept=".xlsx,.xls,.xlsm,.xlsb,.ods,.csv"
              data-testid="input-analyze-file"
            />
            {file ? (
              <div className="space-y-3">
                <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                  <FileSpreadsheet className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(2)} KB — click to change</p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="mx-auto w-12 h-12 bg-muted rounded-full flex items-center justify-center">
                  <UploadCloud className="h-6 w-6 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm font-medium">Click to upload Excel file</p>
                  <p className="text-xs text-muted-foreground">.xlsx, .xls, .xlsm, .xlsb, .ods — up to 50 MB</p>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <Button
              disabled={!file || isPending}
              onClick={handleAnalyze}
              data-testid="button-start-analysis"
            >
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isPending ? "Analyzing…" : "Start Analysis"}
            </Button>
          </div>

          {result && (
            <div className="rounded-md bg-green-50 p-4 border border-green-200">
              <div className="flex gap-3">
                <CheckCircle2 className="h-5 w-5 text-green-500 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-medium text-green-800">Analysis Complete</h3>
                  <div className="mt-1.5 text-sm text-green-700 space-y-0.5">
                    <p>{result.message}</p>
                    <ul className="list-disc pl-5 mt-1 space-y-1">
                      <li>Found {result.routesFound} routes</li>
                      <li>Saved {result.routesSaved} new routes to database</li>
                      {result.sheetNames?.length > 0 && (
                        <li>Sheets scanned: {result.sheetNames.join(", ")}</li>
                      )}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-md bg-red-50 p-4 border border-red-200">
              <div className="flex gap-3">
                <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-medium text-red-800">Analysis Failed</h3>
                  <p className="mt-1 text-sm text-red-700">{error}</p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
