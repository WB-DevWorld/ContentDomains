import { Suspense } from "react";
import SignInProblem from "@/features/connected/SignInProblem";
export const metadata = { title: "Sign-in problem", robots: { index: false, follow: false } };
export default function SignInProblemPage() {
  return <Suspense fallback={null}><SignInProblem /></Suspense>;
}
