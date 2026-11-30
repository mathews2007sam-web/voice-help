import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { getAuthContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "VoiceHelp | AI-Powered Multilingual Civic Complaint Assistant",
  description:
    "Your Voice, Your Complaint, Your Solution. Register civic complaints via voice in Tamil, English, Hindi, and Telugu and track their resolution.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const auth = await getAuthContext();

  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <Navbar
          user={
            auth.user
              ? {
                  id: auth.user.id,
                  email: auth.profile?.email ?? auth.user.email ?? "",
                  fullName:
                    auth.profile?.full_name ??
                    auth.user.email?.split("@")[0] ??
                    "Citizen",
                  isAdmin: auth.isAdmin,
                }
              : null
          }
        />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
