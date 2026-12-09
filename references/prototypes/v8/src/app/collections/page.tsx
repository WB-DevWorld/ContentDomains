import Link from "next/link";
import Media from "@/components/Media";
import { edits } from "@/data/catalog";
export const metadata = { title: "Collections" };
export default function Collections() {
  return (
    <div className="page-wrap interior">
      <p className="eyebrow">Editorial</p>
      <h1>Collections</h1>
      <p className="lede">
        Explore looks together by texture, shape and technique.
      </p>
      <div className="edit-grid">
        {edits.map((edit) => (
          <Link
            className="edit-tile"
            href={"/collection/" + edit.slug + "/"}
            key={edit.slug}
          >
            <div>
              <Media
                hero={edit.slug === "the-braid-edit"}
                src={edit.image}
                alt=""
              />
            </div>
            <h2>{edit.title}</h2>
            <small>{edit.items.length} looks</small>
          </Link>
        ))}
      </div>
    </div>
  );
}
