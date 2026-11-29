import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { ProfileForm } from "@/components/ProfileForm";

export default async function ProfilePage() {
  const auth = await getAuthContext();

  if (!auth.configured) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10">
        <SetupNotice missingVars={auth.missingEnv} />
      </div>
    );
  }

  if (!auth.user || !auth.profile) {
    redirect("/login?redirect=/profile");
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
      <ProfileForm profile={auth.profile} />
    </div>
  );
}
