import { AccountSuspension } from "@/components/admin/account-suspension";
import type { ModeratedAccount } from "@/lib/moderated-account";

export function AccountList({
  accounts,
  onChange,
}: {
  accounts: ModeratedAccount[];
  onChange?: () => void;
}) {
  return (
    <ul className="divide-y rounded-md border">
      {accounts.map((account) => (
        <li
          key={account.id}
          className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between"
        >
          <div className="min-w-0">
            <p className="font-medium">{account.name || "Sin nombre"}</p>
            <p className="break-all text-sm text-muted-foreground">{account.email}</p>
          </div>
          <div className="min-w-0 sm:max-w-sm">
            <AccountSuspension account={account} onChange={onChange} />
          </div>
        </li>
      ))}
    </ul>
  );
}
