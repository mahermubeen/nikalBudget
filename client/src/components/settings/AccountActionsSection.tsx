import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { logout } from "@/lib/authUtils";

/** Clears everything this app stored on the device (storage, caches, service workers). */
async function clearAppData(): Promise<void> {
  localStorage.clear();
  sessionStorage.clear();
  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  }
  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((r) => r.unregister()));
  }
}

export function AccountActionsSection() {
  const { toast } = useToast();

  const clearAndClose = async () => {
    try {
      await clearAppData();
      toast({ title: "Cache Cleared", description: "Application cache has been cleared successfully. Closing app..." });
      // window.close() only works for windows a script opened (or some installed PWAs);
      // otherwise reload the start page, which restarts the app in a clean state.
      setTimeout(() => {
        window.close();
        window.location.href = "/";
      }, 1000);
    } catch (error) {
      console.error("Error clearing cache:", error);
      toast({ title: "Error", description: "Failed to clear some caches.", variant: "destructive" });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Account Actions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button variant="outline" onClick={() => void logout()} className="w-full sm:w-auto h-12" data-testid="button-logout-settings">
          Log Out
        </Button>
        <div className="pt-4 border-t">
          <h4 className="text-sm font-medium mb-2 text-muted-foreground">App Maintenance</h4>
          <Button variant="destructive" onClick={clearAndClose} className="w-full sm:w-auto h-12" data-testid="button-clear-cache">
            Clear Cache &amp; Close App
          </Button>
          <p className="text-xs text-muted-foreground mt-2">
            Use this if you're experiencing issues. It will clear all app data from this device and attempt to close the app.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
