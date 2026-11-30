import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import type { User } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApiMutation } from "@/hooks/useApiMutation";
import { apiRequest } from "@/lib/queryClient";
import { currencies } from "@/lib/currency";

export function CurrencySection({ user }: { user: User }) {
  const [selected, setSelected] = useState(user.currencyCode || "PKR");
  useEffect(() => setSelected(user.currencyCode || "PKR"), [user]);

  const updateCurrency = useApiMutation<string>({
    request: (currencyCode) => apiRequest("PATCH", "/api/settings/currency", { currencyCode }),
    invalidate: [["/api/auth/user"]],
    successToast: "Currency Updated",
    errorMessage: "Failed to update currency. Please try again.",
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Currency</CardTitle>
        <CardDescription>Choose your preferred display currency. All amounts will be formatted accordingly.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="currency">Display Currency</Label>
          <Select value={selected} onValueChange={setSelected}>
            <SelectTrigger id="currency" className="h-12" data-testid="select-currency">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencies.map((currency) => (
                <SelectItem key={currency.code} value={currency.code} data-testid={`option-currency-${currency.code}`}>
                  {currency.symbol} {currency.code} - {currency.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          onClick={() => updateCurrency.mutate(selected)}
          disabled={updateCurrency.isPending || selected === user.currencyCode}
          className="w-full sm:w-auto h-12"
          data-testid="button-save-currency"
        >
          {updateCurrency.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save Changes
        </Button>
      </CardContent>
    </Card>
  );
}
