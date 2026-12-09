import Link from "next/link";
import Media from "@/components/Media";
import { makers, looks } from "@/data/catalog";
import Icon from "@/components/Icon";
export const metadata = { title: "Makers" };
export default function Makers() {
  return (
    <div className="page-wrap interior">
      <p className="eyebrow">Accra, Ghana</p>
      <h1>Meet the makers</h1>
      <p className="lede">
        Find the person behind a look and explore their portfolio.
      </p>
      <p>
        <Link className="solid-control" href="/community/">
          Browse the editorial community
        </Link>
      </p>
      <div className="maker-list">
        {makers.map((m) => (
          <Link
            className="maker-tile"
            href={"/maker/" + m.makerSlug + "/"}
            key={m.makerSlug}
          >
            <Media src={m.image} alt="" />
            <div>
              <span className="eyebrow">Maker portfolio</span>
              <h2>{m.maker}</h2>
              <p>
                <Icon name="pin" size={15} />
                {m.area}
              </p>
              <small>
                {Array.from(
                  new Set(
                    looks
                      .filter((l) => l.makerSlug === m.makerSlug)
                      .map((l) => l.category),
                  ),
                ).join(" · ")}
              </small>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
