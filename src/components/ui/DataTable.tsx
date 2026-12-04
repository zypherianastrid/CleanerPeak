import { useState, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { ScrollArea } from "./ScrollArea";

export interface DataTableProps<TData> {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  caption?: string;
  maxHeightClass?: string;
  emptyState?: ReactNode;
  onRowClick?: (row: TData) => void;
  className?: string;
}

export function DataTable<TData>({
  data,
  columns,
  caption,
  maxHeightClass = "max-h-[360px]",
  emptyState,
  onRowClick,
  className,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (data.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <ScrollArea className={cn("w-full", maxHeightClass, className)}>
      <table className="w-full border-collapse text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const canSort = header.column.getCanSort();
                const sorted = header.column.getIsSorted();
                const ariaSort =
                  sorted === "asc"
                    ? "ascending"
                    : sorted === "desc"
                      ? "descending"
                      : canSort
                        ? "none"
                        : undefined;
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={ariaSort}
                    className="py-2.5 px-2 text-xs font-medium text-[var(--cp-text-muted)] first:pl-0 last:pr-0 select-none"
                  >
                    {header.isPlaceholder ? null : canSort ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex min-h-[28px] items-center gap-1.5 rounded px-1.5 py-1 -mx-1.5 -my-1 text-left hover:text-[var(--cp-text-primary)] cursor-pointer transition-colors"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sorted === "asc" ? (
                          <ArrowUp
                            className="h-3.5 w-3.5 text-[var(--cp-accent)]"
                            aria-hidden="true"
                          />
                        ) : sorted === "desc" ? (
                          <ArrowDown
                            className="h-3.5 w-3.5 text-[var(--cp-accent)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              onClick={onRowClick ? () => onRowClick(row.original) : undefined}
              className={cn(
                "border-t border-[var(--cp-border-subtle)] transition-colors duration-100",
                onRowClick
                  ? "cursor-pointer hover:bg-[var(--cp-bg-elevated)]/60"
                  : "hover:bg-[var(--cp-bg-elevated)]/30",
              )}
            >
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="py-3 px-2 first:pl-0 last:pr-0">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollArea>
  );
}
