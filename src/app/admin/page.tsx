import { redirect } from "next/navigation";
import { AdminLogoutButton } from "@/components/admin-login-form";
import { AdminReportList } from "@/components/admin-reports";
import { AdminShell } from "@/components/admin-shell";
import { getAdminAccess } from "@/lib/admin-auth";

export default async function AdminPage() {
  const access = await getAdminAccess();
  if (access.status === 401) redirect("/admin/login");
  if (access.status !== 200) {
    return (
      <section className="section shell narrow">
        <h1 className="page-title">
          {access.status === 403 ? "Akses tidak diizinkan" : "Layanan admin belum tersedia"}
        </h1>
        <p className="lead">
          {access.status === 403
            ? "Akun ini belum mendapat izin admin dari pengelola."
            : "Akses admin belum dapat diperiksa. Silakan coba lagi nanti."}
        </p>
        <AdminLogoutButton />
      </section>
    );
  }

  return (
    <AdminShell userEmail={access.user.email || "Admin"} activeNav="queue">
      <AdminReportList />
    </AdminShell>
  );
}
