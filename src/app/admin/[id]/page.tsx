import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminReportEditor } from "@/components/admin-reports";
import { AdminShell } from "@/components/admin-shell";
import { ArrowLeftIcon } from "@/components/icons";
import { getAdminAccess } from "@/lib/admin-auth";

export default async function AdminReportPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getAdminAccess();
  if (access.status === 401) redirect("/admin/login");
  if (access.status !== 200) {
    return (
      <section className="section shell narrow">
        <h1 className="page-title">Akses admin tidak tersedia</h1>
        <p>Periksa izin akun atau coba lagi nanti.</p>
      </section>
    );
  }

  const { id } = await params;
  const isNew = id === "new";

  return (
    <AdminShell userEmail={access.user.email || "Admin"} activeNav={isNew ? "new" : "detail"}>
      <div className={isNew ? "admin-new-wrap" : "admin-editor-wrap"}>
        <Link className="text-link" href="/admin" style={{ marginBottom: 12 }}>
          <ArrowLeftIcon size={15} /> Antrean laporan
        </Link>
        <div className="admin-header-row" style={{ marginBottom: 20 }}>
          <div>
            <h1>{isNew ? "Buat draft laporan" : "Tinjau laporan"}</h1>
            <p>
              {isNew
                ? "Tambahkan klaim baru secara manual atau jalankan analisis otomatis untuk membuat draft."
                : "Periksa bukti, tentukan hasil tinjauan editorial, simpan draft, lalu setujui publikasi."}
            </p>
          </div>
        </div>
        <AdminReportEditor key={id} id={isNew ? undefined : id} />
      </div>
    </AdminShell>
  );
}
