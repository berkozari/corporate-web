import { FileText, Image, Newspaper } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const metrics = [
  {
    title: "Pages",
    description: "Corporate website pages",
    icon: FileText,
  },
  {
    title: "Media",
    description: "Media library assets",
    icon: Image,
  },
  {
    title: "Posts",
    description: "Blog content",
    icon: Newspaper,
  },
] as const;

export function DashboardOverview() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Badge variant="secondary">Project Foundation</Badge>

        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>

        <p className="text-muted-foreground">Welcome to your content management system.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((metric) => (
          <Card key={metric.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm font-medium">{metric.title}</CardTitle>

              <metric.icon className="size-4 text-muted-foreground" aria-hidden="true" />
            </CardHeader>

            <CardContent>
              <p className="text-2xl font-bold">—</p>

              <p className="text-xs text-muted-foreground">{metric.description}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Project Foundation</CardTitle>

          <CardDescription>CMS infrastructure is under development.</CardDescription>
        </CardHeader>

        <CardContent>
          <p className="text-sm text-muted-foreground">
            Content management, media storage and publishing modules will be available in upcoming
            milestones.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
