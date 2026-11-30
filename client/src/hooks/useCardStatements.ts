// The selected card's statements and which one is chosen, for the add-expense dialog.
// The query is keyed per card and month, so a late answer for a card the user has left
// can't replace this card's list (audit finding F-001).
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { defaultStatementId, statementsQueryOptions, type CardStatement } from "@/lib/statements";

const NO_STATEMENTS: CardStatement[] = [];

export function useCardStatements(cardId: string | undefined, year: number, month: number) {
  const query = useQuery({ ...statementsQueryOptions(cardId ?? "", year, month), enabled: Boolean(cardId) });
  const statements = cardId ? (query.data ?? NO_STATEMENTS) : NO_STATEMENTS;
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);

  // Keep the selection on one of this card's statements: the viewed month's by default.
  useEffect(() => {
    if (!cardId) return setSelectedId(undefined);
    setSelectedId((current) =>
      current && statements.some((s) => s.id === current && s.cardId === cardId) ? current : defaultStatementId(statements, cardId, year, month),
    );
  }, [cardId, statements, year, month]);

  return { statements, loading: Boolean(cardId) && query.isLoading, selectedId, setSelectedId };
}
