import { permanentRedirect } from "next/navigation";
// Article settings moved into the admin area (M-025).
export default function ArticleSettingsMoved() {
  permanentRedirect("/admin/settings/articles/");
}
