import type { CalculatorDef } from "@/lib/calculators/registry";
import { compareFields } from "@/lib/analysis/document-check";
export function DocumentCheck({
  def,
  source,
  values,
  filename,
  checked,
  onCheck,
  ready,
}: {
  def: CalculatorDef;
  source: Record<string, string>;
  values: Record<string, string>;
  filename: string;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  ready: boolean;
}) {
  const rows = compareFields(def, source, values);
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h3 className="font-semibold break-all">Check against {filename}</h3>
      <p className="text-sm text-muted-foreground">
        Suggestions can contain errors. Check units and every value against the document, including
        defaults and manually entered values.
      </p>
      <div className="overflow-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              {["Field", "Suggestion", "Current value", "Comparison"].map((t) => (
                <th className="p-2" key={t}>
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr className="border-t" key={r.key}>
                <th scope="row" className="p-2 font-medium">
                  {r.label}
                </th>
                <td className="max-w-56 break-words p-2">{r.raw}</td>
                <td className="max-w-56 break-words p-2 font-semibold">{r.value}</td>
                <td
                  className={
                    r.status === "Unchanged"
                      ? "p-2 text-muted-foreground"
                      : "p-2 font-medium text-amber-800"
                  }
                >
                  {r.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!ready && (
        <p role="status" className="text-sm text-amber-800">
          Complete the calculator with valid inputs before confirming.
        </p>
      )}
      <label className="flex items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          className="size-4"
          checked={checked}
          disabled={!ready}
          onChange={(e) => onCheck(e.currentTarget.checked)}
        />
        I checked these values and units against the source document.
      </label>
    </section>
  );
}
