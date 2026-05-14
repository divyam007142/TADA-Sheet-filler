import { useState } from "react";
import { useListRoutes, useDeleteRoute, getListRoutesQueryKey, useCreateRoute } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Trash2, Search, Plus, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export default function Routes() {
  const [search, setSearch] = useState("");
  const { data: routes, isLoading } = useListRoutes({ search: search || undefined });
  const deleteMutation = useDeleteRoute();
  const createMutation = useCreateRoute();
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [newRoute, setNewRoute] = useState({ from: "", to: "", distance: "" });

  const handleDelete = (id: number) => {
    if (confirm("Are you sure you want to delete this route?")) {
      deleteMutation.mutate({ id }, {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getListRoutesQueryKey() })
      });
    }
  };

  const handleCreate = () => {
    createMutation.mutate({ 
      data: { 
        from: newRoute.from, 
        to: newRoute.to, 
        distance: Number(newRoute.distance) 
      } 
    }, {
      onSuccess: () => {
        setIsDialogOpen(false);
        setNewRoute({ from: "", to: "", distance: "" });
        queryClient.invalidateQueries({ queryKey: getListRoutesQueryKey() });
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="relative w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Search routes..." 
            className="pl-8" 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-2 h-4 w-4"/> Add Route</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add New Route</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">From</label>
                <Input value={newRoute.from} onChange={e => setNewRoute({...newRoute, from: e.target.value})} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">To</label>
                <Input value={newRoute.to} onChange={e => setNewRoute({...newRoute, to: e.target.value})} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Distance (km)</label>
                <Input type="number" value={newRoute.distance} onChange={e => setNewRoute({...newRoute, distance: e.target.value})} />
              </div>
              <Button className="w-full" onClick={handleCreate} disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Route
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Learned Routes Database</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead className="text-right">Distance (km)</TableHead>
                <TableHead className="text-right">Usage Count</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">Loading routes...</TableCell>
                </TableRow>
              )}
              {routes?.map((route) => (
                <TableRow key={route.id}>
                  <TableCell className="font-medium">{route.from}</TableCell>
                  <TableCell>{route.to}</TableCell>
                  <TableCell className="text-right">{route.distance}</TableCell>
                  <TableCell className="text-right">{route.usageCount || 0}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(route.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {routes?.length === 0 && !isLoading && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    No routes found matching your search.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
