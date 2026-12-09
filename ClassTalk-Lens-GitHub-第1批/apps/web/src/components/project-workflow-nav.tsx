import Link from "next/link";

const steps = [
  ["structure", "结构审核"],
  ["coding", "编码复核"],
  ["statistics", "结果与导出"],
  ["evaluation", "编码评测"],
] as const;

export function ProjectWorkflowNav({
  projectId,
  current,
}: {
  projectId: string;
  current: (typeof steps)[number][0];
}) {
  return (
    <nav className="project-workflow-nav" aria-label="课堂项目流程">
      {steps.map(([path, label]) => (
        <Link key={path} aria-current={current === path ? "page" : undefined}
          href={`/projects/${projectId}/${path}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
