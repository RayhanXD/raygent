import { redirect } from "next/navigation";

/** Legacy mock route; analysis UI lives on `/analyze`. */
export default function LoadingPage() {
  redirect("/");
}
