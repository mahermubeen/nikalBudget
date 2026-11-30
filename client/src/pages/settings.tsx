// Account settings. Each card is its own component with its own state and save
// action (audit finding F-027); this page only lays them out.
import { useLocation } from "wouter";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useRequireSignIn } from "@/hooks/useAuth";
import { logout } from "@/lib/authUtils";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { ProfileSection } from "@/components/settings/ProfileSection";
import { CurrencySection } from "@/components/settings/CurrencySection";
import { PasswordSection } from "@/components/settings/PasswordSection";
import { AccountActionsSection } from "@/components/settings/AccountActionsSection";

export default function Settings() {
  const [, navigate] = useLocation();
  const { user, isLoading } = useRequireSignIn();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!user) return null;

  return (
    <div className="min-h-screen flex flex-col">
      <Header onLogout={() => void logout()} showSettings={false} />
      <main className="flex-1 container mx-auto px-4 py-8 max-w-2xl">
        <div className="space-y-6">
          <div>
            <Button variant="ghost" size="sm" onClick={() => navigate("/")} className="mb-4 -ml-2">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Dashboard
            </Button>
            <h1 className="text-3xl font-bold">Settings</h1>
            <p className="text-muted-foreground mt-1">Manage your account preferences</p>
          </div>
          <ProfileSection user={user} />
          <CurrencySection user={user} />
          <PasswordSection />
          <AccountActionsSection />
        </div>
      </main>
      <Footer />
    </div>
  );
}
