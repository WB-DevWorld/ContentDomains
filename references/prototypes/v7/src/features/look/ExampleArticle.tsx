const paragraphs = [
  "Soft knotless braids can be difficult to compare from a single finished photograph. The pictures in this post show three different things: the way the finished braids fall, the arrangement of the sections at the roots, and the length and silhouette from behind. If you are collecting references for an appointment, save the angles that show the details you want to discuss. A front-facing reference alone may leave out the parting or the way the ends will sit when you wear the braids down.",
  "In the spoken explanation, the creator describes dividing the hair into neat sections, starting the braid with the natural hair and then adding small amounts as the braid reaches its full width. The close-up is there to illustrate the sectioning. Notice how the parts follow the shape of the head. The finished braid and the parting are separate choices. If one of those choices matters more to you, point it out in the photograph so the stylist knows what you are using as a reference.",
  "The creator also suggests discussing length and how you usually wear your hair. Use the back photograph to talk through length. Use the front photograph to compare a middle part and a side part. Even when the section count and length stay the same, moving the part changes the way the hair frames the face. The example uses a simple finish to make the structure of the braids easier to see.",
  "If you want a similar look and plan to use someone in your own area, start the conversation with the photograph and the detail you saved it for. Ask the provider to show an example of their own work before you make an appointment. In the Services tab, the person credited with the post and the people offering a related service are identified separately. Use the provider’s service area to decide whether contacting them makes sense. The picture establishes what this example shows. Your conversation establishes what that provider can offer you.",
];

export default function ExampleArticle({ slug }: { slug: string }) {
  if (slug !== "soft-knotless-braids") return null;
  return (
    <details className="ld-post-notes">
      <summary>Read the full explanation</summary>
      <p>
        <small>
          Illustrative AI-assisted article based on the sample narration.
        </small>
      </p>
      {paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </details>
  );
}
