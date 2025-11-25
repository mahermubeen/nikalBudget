import { Button } from "@/components/ui/button";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { Download, Apple, Smartphone, Monitor } from "lucide-react";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function DownloadButtons() {
  const { isInstallable, isInstalled, promptInstall, platform, isIOSSafari } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);
  const [instructionPlatform, setInstructionPlatform] = useState<string>('');

  const handleInstall = async (selectedPlatform: string) => {
    // For iOS Safari, show instructions instead of prompting
    if (selectedPlatform === 'ios') {
      setInstructionPlatform('ios');
      setShowInstructions(true);
      return;
    }

    // For Android/Desktop, try to prompt install
    if (isInstallable) {
      const installed = await promptInstall();
      if (!installed) {
        // If prompt was dismissed, show instructions
        setInstructionPlatform(selectedPlatform);
        setShowInstructions(true);
      }
    } else {
      // Show instructions if install prompt not available
      setInstructionPlatform(selectedPlatform);
      setShowInstructions(true);
    }
  };

  const getInstructions = () => {
    switch (instructionPlatform) {
      case 'ios':
        return (
          <ol className="list-decimal list-inside space-y-2 text-sm">
            <li>Open this website in <strong>Safari</strong> browser</li>
            <li>Tap the <strong>Share</strong> button (square with arrow pointing up)</li>
            <li>Scroll down and tap <strong>"Add to Home Screen"</strong></li>
            <li>Tap <strong>"Add"</strong> in the top right corner</li>
            <li>The Budget Nikal app icon will appear on your home screen</li>
          </ol>
        );
      case 'android':
        return (
          <ol className="list-decimal list-inside space-y-2 text-sm">
            <li>Open this website in <strong>Chrome</strong> browser</li>
            <li>Tap the <strong>menu</strong> (three dots) in the top right</li>
            <li>Select <strong>"Add to Home screen"</strong> or <strong>"Install app"</strong></li>
            <li>Tap <strong>"Install"</strong> or <strong>"Add"</strong></li>
            <li>The Budget Nikal app icon will appear on your home screen</li>
          </ol>
        );
      case 'mac':
      case 'windows':
      case 'linux':
        return (
          <ol className="list-decimal list-inside space-y-2 text-sm">
            <li>Open this website in <strong>Chrome</strong> or <strong>Edge</strong> browser</li>
            <li>Look for the <strong>install icon</strong> (⊕ or computer icon) in the address bar</li>
            <li>Click the icon and select <strong>"Install"</strong></li>
            <li>Or click the <strong>menu</strong> (three dots) → <strong>"Install Budget Nikal"</strong></li>
            <li>The app will open in its own window and appear in your applications</li>
          </ol>
        );
      default:
        return (
          <p className="text-sm">
            To install Budget Nikal, open this website in Chrome, Edge, or Safari and look for the install option in your browser menu.
          </p>
        );
    }
  };

  if (isInstalled) {
    return (
      <div className="text-center">
        <div className="inline-flex items-center gap-2 px-4 py-2 bg-green-50 text-green-700 rounded-lg">
          <Download className="h-5 w-5" />
          <span className="font-medium">App Already Installed!</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4">
        <p className="text-center text-sm text-muted-foreground">
          Download Budget Nikal for your device:
        </p>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* iOS Button */}
          <Button
            variant={platform === 'ios' ? 'default' : 'outline'}
            className="h-auto py-4 flex flex-col gap-2"
            onClick={() => handleInstall('ios')}
          >
            <Apple className="h-6 w-6" />
            <span className="text-xs font-medium">iOS / iPhone</span>
          </Button>

          {/* Android Button */}
          <Button
            variant={platform === 'android' ? 'default' : 'outline'}
            className="h-auto py-4 flex flex-col gap-2"
            onClick={() => handleInstall('android')}
          >
            <Smartphone className="h-6 w-6" />
            <span className="text-xs font-medium">Android</span>
          </Button>

          {/* Windows Button */}
          <Button
            variant={platform === 'windows' ? 'default' : 'outline'}
            className="h-auto py-4 flex flex-col gap-2"
            onClick={() => handleInstall('windows')}
          >
            <Monitor className="h-6 w-6" />
            <span className="text-xs font-medium">Windows</span>
          </Button>

          {/* Mac Button */}
          <Button
            variant={platform === 'mac' ? 'default' : 'outline'}
            className="h-auto py-4 flex flex-col gap-2"
            onClick={() => handleInstall('mac')}
          >
            <Apple className="h-6 w-6" />
            <span className="text-xs font-medium">Mac</span>
          </Button>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          Install once, use like a native app • Works offline • Free forever
        </p>
      </div>

      {/* Installation Instructions Dialog */}
      <Dialog open={showInstructions} onOpenChange={setShowInstructions}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="h-5 w-5" />
              Install Budget Nikal
            </DialogTitle>
            <DialogDescription>
              Follow these steps to install Budget Nikal on your device:
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            {getInstructions()}
          </div>

          <div className="bg-muted p-4 rounded-lg">
            <p className="text-xs text-muted-foreground">
              <strong>Note:</strong> The installed app will work exactly like the website, with all your data synced. You'll get a dedicated app icon and full-screen experience!
            </p>
          </div>

          <Button onClick={() => setShowInstructions(false)} className="w-full">
            Got it!
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
