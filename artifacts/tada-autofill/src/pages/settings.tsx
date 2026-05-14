import { useState, useEffect } from "react";
import { useGetSettings, useUpdateSettings, getGetSettingsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2, Save } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

export default function Settings() {
  const { data: settings, isLoading } = useGetSettings();
  const updateMutation = useUpdateSettings();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [form, setForm] = useState({
    bikeRate: 4,
    carRate: 10,
    trainRate: 2,
    busRate: 2,
    dailyLodging: 0,
    dailyDietary: 0,
  });

  useEffect(() => {
    if (settings) {
      setForm({
        bikeRate: settings.bikeRate,
        carRate: settings.carRate,
        trainRate: settings.trainRate,
        busRate: settings.busRate,
        dailyLodging: settings.dailyLodging ?? 0,
        dailyDietary: settings.dailyDietary ?? 0,
      });
    }
  }, [settings]);

  const handleSave = () => {
    updateMutation.mutate({ data: form }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        toast({ title: "Settings saved successfully" });
      },
    });
  };

  if (isLoading) return <div className="p-8 text-center text-muted-foreground">Loading settings...</div>;

  return (
    <div className="max-w-2xl mx-auto space-y-6">

      <Card>
        <CardHeader>
          <CardTitle>Travel Allowance Rates</CardTitle>
          <CardDescription>Per-kilometre reimbursement rates for each travel mode. Applied TA = Distance × Rate.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium">Bike Rate (₹ per km)</label>
              <Input
                type="number"
                value={form.bikeRate}
                onChange={(e) => setForm({ ...form, bikeRate: Number(e.target.value) })}
                data-testid="input-bike-rate"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Car Rate (₹ per km)</label>
              <Input
                type="number"
                value={form.carRate}
                onChange={(e) => setForm({ ...form, carRate: Number(e.target.value) })}
                data-testid="input-car-rate"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Train Rate (₹ per km)</label>
              <Input
                type="number"
                value={form.trainRate}
                onChange={(e) => setForm({ ...form, trainRate: Number(e.target.value) })}
                data-testid="input-train-rate"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Bus Rate (₹ per km)</label>
              <Input
                type="number"
                value={form.busRate}
                onChange={(e) => setForm({ ...form, busRate: Number(e.target.value) })}
                data-testid="input-bus-rate"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daily Allowances</CardTitle>
          <CardDescription>
            Default daily flat rates for lodging and dietary expenses. These are applied per entry in the Generate Sheet
            page (you can also edit them per entry manually).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium">Daily Lodging (₹ per day)</label>
              <Input
                type="number"
                value={form.dailyLodging}
                onChange={(e) => setForm({ ...form, dailyLodging: Number(e.target.value) })}
                data-testid="input-daily-lodging"
              />
              <p className="text-xs text-muted-foreground">Applied Lodging column in Excel sheet</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Daily Dietary (₹ per day)</label>
              <Input
                type="number"
                value={form.dailyDietary}
                onChange={(e) => setForm({ ...form, dailyDietary: Number(e.target.value) })}
                data-testid="input-daily-dietary"
              />
              <p className="text-xs text-muted-foreground">Applied Dietary column in Excel sheet</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={updateMutation.isPending} data-testid="button-save-settings">
          {updateMutation.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Save Settings
        </Button>
      </div>
    </div>
  );
}
