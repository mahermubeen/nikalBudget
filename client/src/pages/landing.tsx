import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Footer } from "@/components/Footer";
import { Logo } from "@/components/Logo";
import { DownloadButtons } from "@/components/DownloadButtons";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { Wallet, CreditCard, TrendingUp, Calculator } from "lucide-react";

export default function Landing() {
  const [, navigate] = useLocation();
  const { isInstalled } = usePWAInstall();
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b">
        <div className="container mx-auto px-4 h-16 flex items-center gap-3">
          <Logo size={36} />
          <h1 className="text-xl font-bold text-primary">Budget Nikal</h1>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center py-12 px-4">
        <div className="max-w-4xl w-full space-y-8">
          {/* Hero Section */}
          <div className="text-center space-y-4">
            <h2 className="text-4xl sm:text-5xl font-bold tracking-tight">
              Smart Budget Management
            </h2>
            <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto">
              Track your income, manage credit cards with intelligent cycle prediction, 
              and plan cash withdrawals with ease.
            </p>
          </div>

          {/* Features Grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 py-8">
            <div className="flex flex-col items-center text-center space-y-3 p-6">
              <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                <Wallet className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold">Budget Planning</h3>
              <p className="text-sm text-muted-foreground">
                Organize income and expenses by month
              </p>
            </div>

            <div className="flex flex-col items-center text-center space-y-3 p-6">
              <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                <CreditCard className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold">Card Tracking</h3>
              <p className="text-sm text-muted-foreground">
                Automatic statement & due date prediction
              </p>
            </div>

            <div className="flex flex-col items-center text-center space-y-3 p-6">
              <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                <Calculator className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold">Smart Calculations</h3>
              <p className="text-sm text-muted-foreground">
                Real-time totals and financial insights
              </p>
            </div>

            <div className="flex flex-col items-center text-center space-y-3 p-6">
              <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                <TrendingUp className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-semibold">Cash-Out Planner</h3>
              <p className="text-sm text-muted-foreground">
                Optimize card withdrawals intelligently
              </p>
            </div>
          </div>

          {/* Download Section - Only show if app is NOT installed */}
          {!isInstalled && (
            <div className="border-t pt-8 space-y-6">
              <div className="text-center">
                <h3 className="text-2xl font-bold mb-2">Download the App</h3>
                <p className="text-muted-foreground">
                  Install Budget Nikal on your device for the best experience
                </p>
              </div>
              <DownloadButtons />
            </div>
          )}

          {/* CTA */}
          <div className="text-center space-y-4 border-t pt-8">
            <Button
              size="lg"
              className="text-lg px-8 h-12"
              onClick={() => navigate('/login')}
              data-testid="button-login"
            >
              Get Started
            </Button>
            <p className="text-sm text-muted-foreground">
              Sign in to manage your budget
            </p>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
