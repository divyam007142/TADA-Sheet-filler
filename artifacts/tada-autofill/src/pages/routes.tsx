import { useState } from "react";
import {
  useListRoutes,
  useDeleteRoute,
  useCreateRoute,
  useUpdateRoute,
  getListRoutesQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Trash2, Search, Plus, Loader2, Pencil, MapPin, IndianRupee, X, Check } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";

type RouteRow = {
  id: string;
  from: string;
  to: string;
  distance: number;
  lodgingRate?: number | null;
  dietaryRate?: number | null;
  usageCount?: number;
};

type EditState = {
  from: string;
  to: string;
  distance: string;
  lodgingRate: string;
  dietaryRate: string;
  notes: string;
};

export default function Routes() {
  const [search, setSearch] = useState("");
  const { data: routes, isLoading } = useListRoutes({ search: search || undefined });
  const deleteMutation = useDeleteRoute();
  const createMutation = useCreateRoute();
  const updateMutation = useUpdateRoute();
  const queryClient = useQueryClient();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newRoute, setNewRoute] = useState<EditState>({ from: "", to: "", distance: "", lodgingRate: "", dietaryRate: "", notes: "" });
  const [editState, setEditState] = useState<EditState>({ from: "", to: "", distance: "", lodgingRate: "", dietaryRate: "", notes: "" });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: getListRoutesQueryKey() });

  const handleDelete = (id: string) => {
    if (confirm("Delete this route?")) {
      deleteMutation.mutate({ id }, { onSuccess: invalidate });
    }
  };

  const handleCreate = () => {
    if (!newRoute.from || !newRoute.to || !newRoute.distance) return;
    createMutation.mutate(
      {
        data: {
          from: newRoute.from.trim(),
          to: newRoute.to.trim(),
          distance: Number(newRoute.distance),
          ...(newRoute.lodgingRate !== "" && { lodgingRate: Number(newRoute.lodgingRate) }),
          ...(newRoute.dietaryRate !== "" && { dietaryRate: Number(newRoute.dietaryRate) }),
          ...(newRoute.notes && { notes: newRoute.notes.trim() }),
        },
      },
      {
        onSuccess: () => {
          setIsAddOpen(false);
          setNewRoute({ from: "", to: "", distance: "", lodgingRate: "", dietaryRate: "", notes: "" });
          invalidate();
        },
      }
    );
  };

  const startEdit = (route: RouteRow) => {
    setEditingId(route.id);
    setEditState({
      from: route.from,
      to: route.to,
      distance: String(route.distance),
      lodgingRate: route.lodgingRate != null ? String(route.lodgingRate) : "",
      dietaryRate: route.dietaryRate != null ? String(route.dietaryRate) : "",
      notes: "",
    });
  };

  const cancelEdit = () => setEditingId(null);

  const saveEdit = (id: string) => {
    updateMutation.mutate(
      {
        id,
        data: {
          from: editState.from.trim(),
          to: editState.to.trim(),
          distance: Number(editState.distance),
          ...(editState.lodgingRate !== "" ? { lodgingRate: Number(editState.lodgingRate) } : { lodgingRate: undefined }),
          ...(editState.dietaryRate !== "" ? { dietaryRate: Number(editState.dietaryRate) } : { dietaryRate: undefined }),
        },
      },
      {
        onSuccess: () => {
          setEditingId(null);
          invalidate();
        },
      }
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="relative w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search routes..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" /> Add Route
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Add New Route</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">From</label>
                  <Input
                    placeholder="Bhagalpur"
                    value={newRoute.from}
                    onChange={(e) => setNewRoute({ ...newRoute, from: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">To</label>
                  <Input
                    placeholder="Sabour"
                    value={newRoute.to}
                    onChange={(e) => setNewRoute({ ...newRoute, to: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Distance (km)</label>
                <Input
                  type="number"
                  placeholder="14"
                  value={newRoute.distance}
                  onChange={(e) => setNewRoute({ ...newRoute, distance: e.target.value })}
                />
              </div>
              <div className="rounded-lg border border-dashed p-3 space-y-3 bg-muted/30">
                <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <IndianRupee className="h-3 w-3" />
                  Per-Trip Allowances for this Destination
                  <span className="font-normal">(leave blank to use global settings defaults)</span>
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Lodging (₹)</label>
                    <Input
                      type="number"
                      placeholder="e.g. 500"
                      value={newRoute.lodgingRate}
                      onChange={(e) => setNewRoute({ ...newRoute, lodgingRate: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Dietary (₹)</label>
                    <Input
                      type="number"
                      placeholder="e.g. 200"
                      value={newRoute.dietaryRate}
                      onChange={(e) => setNewRoute({ ...newRoute, dietaryRate: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Notes (optional)</label>
                <Input
                  placeholder="Via NH-80, toll route..."
                  value={newRoute.notes}
                  onChange={(e) => setNewRoute({ ...newRoute, notes: e.target.value })}
                />
              </div>
              <Button
                className="w-full"
                onClick={handleCreate}
                disabled={createMutation.isPending || !newRoute.from || !newRoute.to || !newRoute.distance}
              >
                {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Route
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Route Database</CardTitle>
          <CardDescription>
            Set per-destination lodging and dietary rates — these override the global defaults when generating sheets.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead className="text-right">Distance</TableHead>
                  <TableHead className="text-right">Lodging / trip</TableHead>
                  <TableHead className="text-right">Dietary / trip</TableHead>
                  <TableHead className="text-right">Uses</TableHead>
                  <TableHead className="w-28 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" />
                      Loading routes...
                    </TableCell>
                  </TableRow>
                )}

                {routes?.map((route) => {
                  const isEditing = editingId === route.id;
                  return (
                    <TableRow key={route.id} className={isEditing ? "bg-muted/40" : undefined}>
                      {isEditing ? (
                        <>
                          <TableCell>
                            <Input value={editState.from} onChange={(e) => setEditState({ ...editState, from: e.target.value })} className="h-8 text-sm" />
                          </TableCell>
                          <TableCell>
                            <Input value={editState.to} onChange={(e) => setEditState({ ...editState, to: e.target.value })} className="h-8 text-sm" />
                          </TableCell>
                          <TableCell className="text-right">
                            <Input type="number" value={editState.distance} onChange={(e) => setEditState({ ...editState, distance: e.target.value })} className="h-8 text-sm w-24 ml-auto text-right" />
                          </TableCell>
                          <TableCell className="text-right">
                            <Input type="number" placeholder="default" value={editState.lodgingRate} onChange={(e) => setEditState({ ...editState, lodgingRate: e.target.value })} className="h-8 text-sm w-28 ml-auto text-right" />
                          </TableCell>
                          <TableCell className="text-right">
                            <Input type="number" placeholder="default" value={editState.dietaryRate} onChange={(e) => setEditState({ ...editState, dietaryRate: e.target.value })} className="h-8 text-sm w-28 ml-auto text-right" />
                          </TableCell>
                          <TableCell />
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => saveEdit(route.id)} disabled={updateMutation.isPending}>
                                {updateMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 text-green-600" />}
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={cancelEdit}>
                                <X className="h-3.5 w-3.5 text-muted-foreground" />
                              </Button>
                            </div>
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              {route.from}
                            </div>
                          </TableCell>
                          <TableCell>{route.to}</TableCell>
                          <TableCell className="text-right font-mono text-sm">{route.distance} km</TableCell>
                          <TableCell className="text-right">
                            {route.lodgingRate != null ? (
                              <span className="text-sm font-medium text-blue-600">{formatCurrency(route.lodgingRate)}</span>
                            ) : (
                              <Badge variant="outline" className="text-[10px] font-normal text-muted-foreground">default</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {route.dietaryRate != null ? (
                              <span className="text-sm font-medium text-emerald-600">{formatCurrency(route.dietaryRate)}</span>
                            ) : (
                              <Badge variant="outline" className="text-[10px] font-normal text-muted-foreground">default</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground text-sm">{route.usageCount ?? 0}</TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => startEdit(route as RouteRow)}>
                                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDelete(route.id)}>
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            </div>
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  );
                })}

                {routes?.length === 0 && !isLoading && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <MapPin className="h-8 w-8 mx-auto mb-2 opacity-30" />
                      <p className="text-sm font-medium">No routes yet</p>
                      <p className="text-xs mt-1">Analyze an old TADA sheet or add routes manually above</p>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
