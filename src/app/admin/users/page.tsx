import { AccountList } from "@/components/admin/account-list";
import { AccountSearch } from "@/components/admin/account-search";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageContainer } from "@/components/page-container";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getSuspendedAccounts } from "@/data/admin-users";

export default async function AdminUsersPage() {
  const suspended = await getSuspendedAccounts();

  return (
    <PageContainer size="2xl">
      <AdminNav />
      <h1 className="scroll-m-20 text-3xl font-semibold tracking-tight w-full mb-6">
        Usuarios
      </h1>
      <div className="flex w-full flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Buscar una cuenta</CardTitle>
            <CardDescription>Desde aquí puedes suspenderla.</CardDescription>
          </CardHeader>
          <CardContent>
            <AccountSearch />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Cuentas suspendidas ({suspended.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {suspended.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay cuentas suspendidas.</p>
            ) : (
              <AccountList accounts={suspended} />
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
