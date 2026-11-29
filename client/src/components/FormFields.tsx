import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseAmount } from "@/lib/currency";

type FieldProps = { id: string; label: string; value: string; onChange: (value: string) => void; hint?: string; optional?: boolean };

function FieldLabel({ id, label, optional }: { id: string; label: string; optional?: boolean }) {
  return (
    <Label htmlFor={id}>
      {label}
      {optional && <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
    </Label>
  );
}

/** A money input that only accepts digits and one decimal point. */
export function MoneyField({ id, label, value, onChange, hint, optional, placeholder = "0" }: FieldProps & { placeholder?: string }) {
  return (
    <div className="space-y-2">
      <FieldLabel id={id} label={label} optional={optional} />
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(parseAmount(e.target.value))}
        placeholder={placeholder}
        className="h-12 font-mono"
        data-testid={`input-${id}`}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function DateField({ id, label, value, onChange, hint, optional }: FieldProps) {
  return (
    <div className="space-y-2">
      <FieldLabel id={id} label={label} optional={optional} />
      <Input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} className="h-12" data-testid={`input-${id}`} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
