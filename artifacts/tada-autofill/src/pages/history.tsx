import { useListGenerationHistory } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { formatDate, formatCurrency } from "@/lib/format";

export default function History() {
  const { data: history, isLoading } = useListGenerationHistory();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Generation History</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Filename</TableHead>
              <TableHead className="text-right">Entries Count</TableHead>
              <TableHead className="text-right">Total TA Amount</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">Loading history...</TableCell>
              </TableRow>
            )}
            {history?.map((record) => (
              <TableRow key={record.id}>
                <TableCell className="font-medium">{formatDate(record.createdAt)}</TableCell>
                <TableCell>{record.filename}</TableCell>
                <TableCell className="text-right">{record.entriesCount}</TableCell>
                <TableCell className="text-right">{formatCurrency(record.totalTA)}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => window.open(`/api/sheets/download/${record.filename}`, '_blank')}>
                    <Download className="h-4 w-4 mr-2" /> Download
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {history?.length === 0 && !isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                  No sheets generated yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
