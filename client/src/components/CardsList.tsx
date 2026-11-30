import { useCallback } from "react";
import type { CreditCard as CreditCardRecord } from "@shared/schema";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, CreditCard, Pencil, Trash2 } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { cardDatesForMonth } from "@/lib/dateUtils";
import { format, parseISO } from "date-fns";
import { SortableList } from "./SortableList";

interface CardsListProps {
  cards: CreditCardRecord[];
  onAdd: () => void;
  onEdit: (card: CreditCardRecord) => void;
  onDelete: (id: string) => void;
  onReorder: (items: CreditCardRecord[]) => void;
  currencyCode?: string;
  currentYear?: number;
  currentMonth?: number;
}

type RowProps = {
  card: CreditCardRecord;
  currencyCode: string;
  datesLabel: string | null;
  onEdit: (card: CreditCardRecord) => void;
  onDelete: (id: string) => void;
};

/** One card: a single responsive row (no separate mobile and desktop copies). */
function CardRow({ card, currencyCode, datesLabel, onEdit, onDelete }: RowProps) {
  return (
    <div className="flex items-start sm:items-center gap-2 sm:gap-3" data-testid={`item-card-${card.id}`}>
      <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
        <CreditCard className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="font-semibold text-sm sm:text-base break-words" data-testid={`text-card-nickname-${card.id}`}>
          {card.nickname}
        </div>
        <div className="text-xs sm:text-sm text-muted-foreground mt-1">
          {card.issuer && <span>{card.issuer} </span>}
          {card.last4 && <span className="font-mono">••{card.last4}</span>}
        </div>
        <div className="text-xs text-muted-foreground mt-1">
          {datesLabel ?? `Statement: Day ${card.statementDay} • Due: Day ${card.dueDay}`}
        </div>
        {card.totalLimit && (
          <div className="text-xs text-muted-foreground mt-1 flex flex-col sm:flex-row sm:gap-1">
            <span>Limit: {formatCurrency(card.totalLimit, currencyCode)}</span>
            {card.availableLimit && (
              <span>
                <span className="hidden sm:inline">| </span>Available: {formatCurrency(card.availableLimit, currencyCode)}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <Button
          variant="ghost"
          size="icon"
          className="h-10 w-10 sm:h-8 sm:w-8"
          onClick={() => onEdit(card)}
          aria-label={`Edit ${card.nickname}`}
          data-testid={`button-edit-card-${card.id}`}
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-10 w-10 sm:h-8 sm:w-8 text-destructive hover:text-destructive"
          onClick={() => onDelete(card.id)}
          aria-label={`Delete ${card.nickname}`}
          data-testid={`button-delete-card-${card.id}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function CardsList({ cards, onAdd, onEdit, onDelete, onReorder, currencyCode = "PKR", currentYear, currentMonth }: CardsListProps) {
  // This month's statement and its due date, e.g. "Statement: Nov 27 - Due: Dec 17".
  const datesLabel = useCallback(
    (card: CreditCardRecord) => {
      if (!currentYear || !currentMonth) return null;
      const { statementDate, dueDate } = cardDatesForMonth(card, currentYear, currentMonth);
      const fmt = (iso: string) => format(parseISO(iso), "MMM d");
      return `Statement: ${fmt(statementDate)} - Due: ${fmt(dueDate)}`;
    },
    [currentYear, currentMonth],
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div>
          <CardTitle className="text-lg leading-7">Credit Cards</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            {cards.length} card{cards.length !== 1 ? "s" : ""} configured
          </p>
        </div>
        <Button size="icon" onClick={onAdd} aria-label="Add credit card" data-testid="button-add-card">
          <Plus className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        {cards.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No credit cards yet. Add one to start tracking cycles!</p>
        ) : (
          <SortableList
            items={cards}
            onReorder={onReorder}
            renderItem={(card) => (
              <CardRow card={card} currencyCode={currencyCode} datesLabel={datesLabel(card)} onEdit={onEdit} onDelete={onDelete} />
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}
