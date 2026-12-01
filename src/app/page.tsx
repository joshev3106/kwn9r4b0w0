import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { CheckForm } from "@/components/check-form";
import {
  ArrowRightIcon,
  BookOpenIcon,
  FileTextIcon,
  LandmarkIcon,
  LeafIcon,
  SearchIcon,
  ShieldCheckIcon,
  UserCheckIcon,
} from "@/components/icons";
import { PublicStatsStrip, RecentReports, ReportsLoading } from "@/components/public-reports";

export const dynamic = "force-dynamic";

const focusCategories = [
  { key: "education", title: "Pendidikan", Icon: BookOpenIcon },
  { key: "politics", title: "Politik", Icon: LandmarkIcon },
  { key: "conservation", title: "Konservasi Alam", Icon: LeafIcon },
] as const;

const workflowSteps = [
  {
    title: "1. Input Klaim",
    desc: "Masukkan URL artikel atau teks klaim yang meragukan ke sistem kami.",
    Icon: FileTextIcon,
    accent: true,
  },
  {
    title: "2. Cari Sumber",
    desc: "Sistem mencari referensi silang dari sumber tepercaya dan media terverifikasi.",
    Icon: SearchIcon,
    accent: false,
  },
  {
    title: "3. Analisis Bukti",
    desc: "Mencocokkan konteks, tanggal, lokasi, dan kutipan bukti yang ditemukan.",
    Icon: ShieldCheckIcon,
    accent: false,
  },
  {
    title: "4. Tinjauan Laporan",
    desc: "Editor memverifikasi hasil sebelum dipublikasikan sebagai laporan resmi.",
    Icon: UserCheckIcon,
    accent: false,
  },
];

export default function Home() {
  return (
    <>
      <section className="hero-stage">
        <Image
          src="/images/hero-left.png"
          alt=""
          width={240}
          height={240}
          className="hero-art hero-art-left"
          aria-hidden="true"
          unoptimized
        />
        <Image
          src="/images/hero-right.png"
          alt=""
          width={240}
          height={240}
          className="hero-art hero-art-right"
          aria-hidden="true"
          unoptimized
        />

        <div className="shell hero-centered">
          <div className="hero-pill">Detect-In · Verifikasi Informasi Publik</div>
          <h1>
            Jangan hanya baca beritanya.
            <br />
            <em>Periksa faktanya.</em>
          </h1>
          <p className="hero-text">
            Periksa klaim tentang pendidikan, politik, dan konservasi alam berdasarkan sumber yang dapat
            ditelusuri dan ditinjau secara independen.
          </p>

          <Suspense
            fallback={
              <div className="stats-strip" aria-hidden="true">
                <div className="stat-card">
                  <div>
                    <strong className="stat-value">—</strong>
                    <span className="stat-label">Klaim Terverifikasi</span>
                  </div>
                </div>
                <div className="stat-card">
                  <div>
                    <strong className="stat-value">—</strong>
                    <span className="stat-label">Hoaks Terdeteksi</span>
                  </div>
                </div>
                <div className="stat-card">
                  <div>
                    <strong className="stat-value">—</strong>
                    <span className="stat-label">Belum Diverifikasi</span>
                  </div>
                </div>
              </div>
            }
          >
            <PublicStatsStrip />
          </Suspense>

          <div className="hero-check-wrap">
            <CheckForm />
          </div>

          <div className="focus-categories">
            <span>Fokus Kategori:</span>
            {focusCategories.map(({ key, title, Icon }) => (
              <Link key={key} href={`/reports?category=${key}`} className="category-chip">
                <Icon size={15} />
                {title}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="cara-kerja" className="section section-white">
        <div className="shell">
          <div className="section-head centered">
            <h2>Bagaimana Detect-In bekerja</h2>
            <p>Proses verifikasi transparan dari klaim hingga publikasi.</p>
          </div>
          <div className="steps-4">
            {workflowSteps.map(({ title, desc, Icon, accent }) => (
              <article className="step-card" key={title}>
                <div className={`step-icon-tile${accent ? " is-accent" : ""}`}>
                  <Icon size={22} />
                </div>
                <h3>{title}</h3>
                <p>{desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          <div className="section-heading-row">
            <div className="section-head" style={{ marginBottom: 0 }}>
              <h2>Laporan Terbaru</h2>
              <p style={{ marginBottom: 0 }}>Klaim publik yang telah selesai diverifikasi oleh tim redaksi.</p>
            </div>
            <Link className="text-link" href="/reports">
              Lihat semua laporan <ArrowRightIcon size={15} />
            </Link>
          </div>
          <Suspense fallback={<ReportsLoading />}>
            <RecentReports />
          </Suspense>
        </div>
      </section>
    </>
  );
}
