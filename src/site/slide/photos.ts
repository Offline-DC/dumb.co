/* The Dumbphone Slide's photos: the one place to change them.
   From the manufacturer's renders (PinkRender3.jpeg, BlackRender3.jpeg: the
   same front, slid-open pose), cut out of their white background and cropped
   to the 4:5 frame the checkout's phone pictures use, so they sit on the pink
   card and the cream summary like the Dumbphone 2's. To swap one: replace the
   PNG (transparent, 4:5, any size), keep the name.
   The picked colour's photo shows; black whenever no colour is picked yet. */
import { getImage } from "astro:assets";
import pink from "../assets/checkout/slide/slide-pink.png";
import black from "../assets/checkout/slide/slide-black.png";

export const SLIDE_COLOURS = ["pink", "black"] as const;
export const SLIDE_DEFAULT_COLOUR = "black";

/* The web sizes Astro makes, at 2x: the step 1 card (64×80 on phones,
   104×130 wider up) and the order summary's thumbnail (36×45). */
const SIZES = { small: 128, large: 208, thumb: 72 };

export async function slidePhotos() {
  const sized = async (src: ImageMetadata) => Object.fromEntries(
    await Promise.all(Object.entries(SIZES).map(async ([k, width]) => [k, (await getImage({ src, width, format: "webp" })).src])),
  ) as Record<keyof typeof SIZES, string>;
  return { pink: await sized(pink), black: await sized(black) };
}
