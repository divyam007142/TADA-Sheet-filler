import { useState, useRef } from "react";
import { useGenerateSheet, useListRoutes } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Plus, Trash2, Download } from "lucide-react";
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
};

export default function Generate() {
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<TravelEntry[]>([]);
  const generateMutation = useGenerateSheet();
  const queryClient = useQueryClient();
  const { data: routes } = useListRoutes();

  const handleAddEntry = () => {
    setEntries([
      ...entries,
      { id: Math.random().toString(), date: "", from: "", to: "", mode: "Bike", distance: 0, rate: 0, appliedTA: 0 }
    ]);
  };

  const handleUpdateEntry = (id: string, field: keyof TravelEntry, value: any) => {
    setEntries(entries.map(e => {
      if (e.id !== id) return e;
      const updated = { ...e, [field]: value };
      
      // Auto-fill logic mock (frontend only for display, backend handles real calculation too but we want immediate feedback)
      if (field === 'from' || field === 'to' || field === 'mode') {
        const route = routes?.find(r => 
          (r.from.toLowerCase() === updated.from.toLowerCase() && r.to.toLowerCase() === updated.to.toLowerCase()) ||
          (r.to.toLowerCase() === updated.from.toLowerCase() && r.from.toLowerCase() === updated.to.toLowerCase())
        );
        if (route) {
          updated.distance = route.distance;
        }
      }
      return updated;
    }));
  };

  const handleRemoveEntry = (id: string) => {
    setEntries(entries.filter(e => e.id !== id));
  };

  const handleGenerate = () => {
    if (!file || entries.length === 0) return;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("entries", JSON.stringify(entries));
    
    generateMutation.mutate({ data: formData as any }, {
      onSuccess: (data) => {
        queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListGenerationHistoryQueryKey() });
        // Trigger download
        window.open(data.downloadUrl, '_blank');
      }
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>1. Template File</CardTitle>
          <CardDescription>Upload a blank TADA template Excel file to fill</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={(e) => e.target.files && setFile(e.target.files[0])} 
              className="hidden" 
              accept=".xlsx,.xls"
            />
            <Button variant="outline" onClick={() => fileInputRef.current?.click()} data-testid="button-select-template">
              {file ? file.name : "Select Template File"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>2. Travel Entries</CardTitle>
            <CardDescription>Enter your travel details</CardDescription>
          </div>
          <Button onClick={handleAddEntry} size="sm" data-testid="button-add-entry">
            <Plus className="mr-2 h-4 w-4" /> Add Entry
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead>Distance (km)</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>
                    <Input 
                      type="date" 
                      value={entry.date} 
                      onChange={(e) => handleUpdateEntry(entry.id, 'date', e.target.value)} 
                    />
                  </TableCell>
                  <TableCell>
                    <Input 
                      placeholder="e.g. Bhagalpur"
                      value={entry.from} 
                      onChange={(e) => handleUpdateEntry(entry.id, 'from', e.target.value)} 
                    />
                  </TableCell>
                  <TableCell>
                    <Input 
                      placeholder="e.g. Sabour"
                      value={entry.to} 
                      onChange={(e) => handleUpdateEntry(entry.id, 'to', e.target.value)} 
                    />
                  </TableCell>
                  <TableCell>
                    <Select value={entry.mode} onValueChange={(val) => handleUpdateEntry(entry.id, 'mode', val)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Bike">Bike</SelectItem>
                        <SelectItem value="Car">Car</SelectItem>
                        <SelectItem value="Train">Train</SelectItem>
                        <SelectItem value="Bus">Bus</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Input 
                      type="number" 
                      value={entry.distance || ""} 
                      onChange={(e) => handleUpdateEntry(entry.id, 'distance', Number(e.target.value))} 
                    />
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon" onClick={() => handleRemoveEntry(entry.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {entries.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    No entries added. Click "Add Entry" to begin.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          <div className="mt-6 flex justify-end">
            <Button 
              size="lg" 
              disabled={!file || entries.length === 0 || generateMutation.isPending} 
              onClick={handleGenerate}
              data-testid="button-generate"
            >
              {generateMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-2 h-4 w-4" />
              )}
              Generate & Download Sheet
            </Button>
          </div>
          
          {generateMutation.isSuccess && generateMutation.data && (
            <div className="mt-4 rounded-md bg-green-50 p-4 text-green-800 text-sm border border-green-200">
              Successfully generated sheet! Processed {generateMutation.data.entriesProcessed} entries.
              Total TA: {formatCurrency(generateMutation.data.totalTA || 0)}.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
