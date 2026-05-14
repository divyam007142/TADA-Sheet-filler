import { useState, useRef } from "react";
import { useAnalyzeSheet } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UploadCloud, FileSpreadsheet, Loader2, CheckCircle2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetStatsQueryKey, getListRoutesQueryKey } from "@workspace/api-client-react";

export default function Analyze() {
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const analyzeMutation = useAnalyzeSheet();
  const queryClient = useQueryClient();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      analyzeMutation.reset();
    }
  };

  const handleAnalyze = () => {
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    
    analyzeMutation.mutate({ data: formData as any }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListRoutesQueryKey() });
      }
    });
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
            className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors ${
              file ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
            }`}
          >
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileChange} 
              className="hidden" 
              accept=".xlsx,.xls"
              data-testid="input-analyze-file"
            />
            {file ? (
              <div className="space-y-4">
                <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                  <FileSpreadsheet className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(2)} KB</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => { setFile(null); analyzeMutation.reset(); }}>
                  Choose different file
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="mx-auto w-12 h-12 bg-muted rounded-full flex items-center justify-center">
                  <UploadCloud className="h-6 w-6 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm font-medium">Click to upload Excel file</p>
                  <p className="text-xs text-muted-foreground">.xlsx or .xls</p>
                </div>
                <Button onClick={() => fileInputRef.current?.click()} data-testid="button-select-file">
                  Select File
                </Button>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <Button 
              disabled={!file || analyzeMutation.isPending} 
              onClick={handleAnalyze}
              data-testid="button-start-analysis"
            >
              {analyzeMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Start Analysis
            </Button>
          </div>

          {analyzeMutation.isSuccess && analyzeMutation.data && (
            <div className="rounded-md bg-green-50 p-4 border border-green-200">
              <div className="flex">
                <div className="flex-shrink-0">
                  <CheckCircle2 className="h-5 w-5 text-green-400" aria-hidden="true" />
                </div>
                <div className="ml-3">
                  <h3 className="text-sm font-medium text-green-800">Analysis Complete</h3>
                  <div className="mt-2 text-sm text-green-700">
                    <p>{analyzeMutation.data.message}</p>
                    <ul className="list-disc pl-5 mt-1 space-y-1">
                      <li>Found {analyzeMutation.data.routesFound} routes</li>
                      <li>Saved {analyzeMutation.data.routesSaved} new routes to database</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {analyzeMutation.isError && (
            <div className="rounded-md bg-red-50 p-4 border border-red-200">
              <h3 className="text-sm font-medium text-red-800">Analysis Failed</h3>
              <p className="mt-1 text-sm text-red-700">
                There was an error analyzing the file. Please make sure it's a valid TADA sheet.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
