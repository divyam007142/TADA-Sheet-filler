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
    bikeRate: 0,
    carRate: 0,
    trainRate: 0,
    busRate: 0
  });

  useEffect(() => {
    if (settings) {
      setForm({
        bikeRate: settings.bikeRate,
        carRate: settings.carRate,
        trainRate: settings.trainRate,
        busRate: settings.busRate
      });
    }
  }, [settings]);

  const handleSave = () => {
    updateMutation.mutate({ data: form }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        toast({ title: "Settings saved successfully" });
      }
    });
  };

  if (isLoading) return <div className="p-8 text-center text-muted-foreground">Loading settings...</div>;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Rate Card Settings</CardTitle>
          <CardDescription>Configure reimbursement rates per kilometer for different modes of travel.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium">Bike Rate (₹/km)</label>
              <Input 
                type="number" 
                value={form.bikeRate} 
                onChange={e => setForm({...form, bikeRate: Number(e.target.value)})} 
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Car Rate (₹/km)</label>
              <Input 
                type="number" 
                value={form.carRate} 
                onChange={e => setForm({...form, carRate: Number(e.target.value)})} 
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Train Rate (₹/km)</label>
              <Input 
                type="number" 
                value={form.trainRate} 
                onChange={e => setForm({...form, trainRate: Number(e.target.value)})} 
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Bus Rate (₹/km)</label>
              <Input 
                type="number" 
                value={form.busRate} 
                onChange={e => setForm({...form, busRate: Number(e.target.value)})} 
              />
            </div>
          </div>
          
          <div className="flex justify-end pt-4">
            <Button onClick={handleSave} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4"/>}
              Save Settings
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
