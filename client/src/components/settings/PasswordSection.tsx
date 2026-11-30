import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { useApiMutation } from "@/hooks/useApiMutation";
import { apiRequest } from "@/lib/queryClient";
import { MIN_PASSWORD_LENGTH, passwordChangeProblem } from "./validation";

function PasswordField({ id, label, value, onChange, placeholder, autoComplete }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder: string; autoComplete: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-12 pr-10"
          data-testid={`input-${id.replace(/([A-Z])/g, "-$1").toLowerCase()}`}
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
          tabIndex={-1}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export function PasswordSection() {
  const { toast } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const changePassword = useApiMutation<{ currentPassword: string; newPassword: string }>({
    request: (data) => apiRequest("POST", "/api/settings/change-password", data),
    invalidate: [],
    onSuccess: () => {
      toast({ title: "Password Changed", description: "Your password has been changed successfully." });
      setCurrent("");
      setNext("");
      setConfirm("");
    },
    errorTitle: "Couldn't change password", // e.g. "Current password is incorrect"
    errorMessage: "Failed to change password. Please check your current password and try again.",
  });

  const submit = () => {
    const problem = passwordChangeProblem({ current, next, confirm });
    if (problem) return toast({ title: "Validation Error", description: problem, variant: "destructive" });
    changePassword.mutate({ currentPassword: current, newPassword: next });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change Password</CardTitle>
        <CardDescription>Update your password to keep your account secure</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <PasswordField id="currentPassword" label="Current Password" value={current} onChange={setCurrent} placeholder="Enter current password" autoComplete="current-password" />
        <PasswordField id="newPassword" label="New Password" value={next} onChange={setNext} placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} autoComplete="new-password" />
        <PasswordField id="confirmPassword" label="Confirm New Password" value={confirm} onChange={setConfirm} placeholder="Re-enter new password" autoComplete="new-password" />
        <Button onClick={submit} disabled={changePassword.isPending || !current || !next || !confirm} className="w-full sm:w-auto h-12" data-testid="button-change-password">
          {changePassword.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Change Password
        </Button>
      </CardContent>
    </Card>
  );
}
