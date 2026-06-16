import { SignIn } from "@clerk/nextjs";

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <SignIn signUpUrl="/signup" forceRedirectUrl="/lobby" />
    </main>
  );
}
