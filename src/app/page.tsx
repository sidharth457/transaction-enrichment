import categories from "@/data/categories.json";
import Workspace from "@/components/Workspace";

export default function Home() {
  return <Workspace names={Object.fromEntries(categories.map((c) => [c.code, c.name]))} />;
}
