import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import type { User } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PhoneInput } from "@/components/PhoneInput";
import { useToast } from "@/hooks/use-toast";
import { useApiMutation } from "@/hooks/useApiMutation";
import { apiRequest } from "@/lib/queryClient";
import { profileProblem } from "./validation";

export function ProfileSection({ user }: { user: User }) {
  const { toast } = useToast();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phoneNumber: "" });
  useEffect(() => {
    setForm({ firstName: user.firstName || "", lastName: user.lastName || "", email: user.email || "", phoneNumber: user.phoneNumber || "" });
  }, [user]);
  const set = (field: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [field]: value }));

  const updateProfile = useApiMutation<typeof form>({
    request: (data) => apiRequest("PATCH", "/api/settings/profile", data),
    invalidate: [["/api/auth/user"]],
    onSuccess: (_vars, data) => {
      const result = data as { message?: string; emailChangePending?: boolean } | undefined;
      toast({
        title: result?.emailChangePending ? "Confirm your new email" : "Profile Updated",
        description: result?.message || "Your profile has been updated successfully.",
      });
    },
    errorTitle: "Couldn't update profile",
    errorMessage: "Failed to update profile. Please try again.",
  });

  const changed =
    form.firstName !== (user.firstName || "") || form.lastName !== (user.lastName || "") || form.email !== (user.email || "") || form.phoneNumber !== (user.phoneNumber || "");

  const save = () => {
    const problem = profileProblem(form);
    if (problem) return toast({ title: "Validation Error", description: problem, variant: "destructive" });
    updateProfile.mutate({ firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), phoneNumber: form.phoneNumber.trim() });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Account Information</CardTitle>
        <CardDescription>Update your personal details</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="firstName">First Name *</Label>
            <Input id="firstName" autoComplete="given-name" value={form.firstName} onChange={(e) => set("firstName")(e.target.value)} placeholder="John" className="h-12" data-testid="input-first-name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lastName">Last Name</Label>
            <Input id="lastName" autoComplete="family-name" value={form.lastName} onChange={(e) => set("lastName")(e.target.value)} placeholder="Doe" className="h-12" data-testid="input-last-name" />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email *</Label>
          <Input id="email" type="email" autoComplete="email" value={form.email} onChange={(e) => set("email")(e.target.value)} placeholder="you@example.com" className="h-12" data-testid="input-email" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phoneNumber">Phone Number</Label>
          <PhoneInput id="phoneNumber" value={form.phoneNumber} onChange={set("phoneNumber")} placeholder="3001234567" data-testid="input-phone-number" />
        </div>
        <Button onClick={save} disabled={updateProfile.isPending || !changed} className="w-full sm:w-auto h-12" data-testid="button-save-profile">
          {updateProfile.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save Changes
        </Button>
      </CardContent>
    </Card>
  );
}
