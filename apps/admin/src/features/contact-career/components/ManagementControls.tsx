import { Button } from "@/components/ui/button";
import type { PaginationMeta } from "@corporate-web/contracts";
export function SelectField({
  label,
  name,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  name: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <select
        name={name}
        className="rounded border bg-background p-2"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">All / select</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Pager({
  pagination,
  onPage,
  disabled = false,
}: {
  pagination: PaginationMeta;
  onPage: (page: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <Button
        type="button"
        variant="outline"
        disabled={disabled || !pagination.hasPreviousPage}
        onClick={() => onPage(pagination.page - 1)}
      >
        Previous
      </Button>
      <span>
        Page {pagination.page} · {pagination.total} records
      </span>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || !pagination.hasNextPage || pagination.page >= 1000}
        onClick={() => onPage(pagination.page + 1)}
      >
        Next
      </Button>
    </div>
  );
}
