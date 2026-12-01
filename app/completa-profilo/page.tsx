import { RegistrationForm } from "../registration-form";

// Dopo il primo accesso con Google: regione, notifiche e consenso privacy.
export default function CompleteProfilePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-4">
      <RegistrationForm google />
    </main>
  );
}
