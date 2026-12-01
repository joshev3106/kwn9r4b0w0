import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin-login-form";
import { ArrowLeftIcon } from "@/components/icons";
import { getAdminAccess } from "@/lib/admin-auth";
import { hasSupabaseConfig } from "@/lib/supabase/server";

export default async function AdminLoginPage() {
  const access = await getAdminAccess();
  if (access.status === 200) redirect("/admin");

  return (
    <section className="admin-login-screen">
      <div className="admin-login-brand">
        <div className="admin-login-logo-box">
          <Image src="/images/detect-in-logo.svg" alt="" width={76} height={76} unoptimized />
        </div>
        <h1>Detect-In</h1>
        <p>Portal verifikasi dan manajemen redaksi</p>
      </div>

      {!hasSupabaseConfig() ? (
        <div className="admin-login-card">
          <div className="notice" role="status" style={{ marginTop: 0 }}>
            Login admin belum dikonfigurasi. Hubungi pengelola.
          </div>
        </div>
      ) : (
        <AdminLoginForm />
      )}

      <p className="admin-login-foot">
        Akses terbatas khusus tim redaksi terverifikasi.
        <Link href="/">
          <ArrowLeftIcon size={14} style={{ verticalAlign: "middle" }} /> Kembali ke Beranda
        </Link>
      </p>
    </section>
  );
}
