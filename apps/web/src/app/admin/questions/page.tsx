import AdminQuestions from "@/features/connected/AdminQuestions";
export const metadata = { title: "Questions · Admin", robots: { index: false, follow: false } };
export default function AdminQuestionsPage() {
  return <AdminQuestions />;
}
