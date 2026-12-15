import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { CheckCircle, XCircle, Download } from 'lucide-react';
import type { GeneratedModel } from '@/hooks/useChat';

function escapeCSV(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function generateCSV(data: GeneratedModel): string {
  const lines: string[] = [];

  // Table 1: Broad Questions + Weights
  lines.push('TABLE 1: Broad Questions');
  lines.push(data.broad_questions.map((q) => escapeCSV(q.question_text)).join(','));
  lines.push(data.broad_questions.map((q) => `${((q.weight ?? 0) * 100).toFixed(1)}%`).join(','));

  // Blank separator
  lines.push('');

  // Table 2: Customer Profiles (Cases × Parameters)
  lines.push('TABLE 2: Customer Profiles (Normalized Values)');
  const headers = ['Profile', 'Outcome', ...data.parameters.map((p) => p.name)];
  lines.push(headers.map(escapeCSV).join(','));

  data.customer_profiles.forEach((profile) => {
    const row = [
      escapeCSV(profile.label),
      profile.outcome ? 'true' : 'false',
      ...data.parameters.map((param) => {
        const pv = profile.parameter_values.find((v) => v.parameter_name === param.name);
        return pv ? pv.normalized_value.toFixed(3) : '';
      }),
    ];
    lines.push(row.join(','));
  });

  return lines.join('\n');
}

interface ModelTablesPreviewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: GeneratedModel | null;
}

export function ModelTablesPreview({ open, onOpenChange, data }: ModelTablesPreviewProps) {
  if (!data) return null;

  const handleDownloadCSV = () => {
    const csv = generateCSV(data);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${data.model.name.replace(/[^a-zA-Z0-9]/g, '_')}_tables.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
        <DialogHeader className="flex flex-row items-center justify-between">
          <DialogTitle>Generated CBR Tables</DialogTitle>
          <Button variant="outline" size="sm" onClick={handleDownloadCSV}>
            <Download className="h-4 w-4 mr-2" />
            Download CSV
          </Button>
        </DialogHeader>

        <div className="space-y-6">
          {/* Table 1: Broad Questions + Weights */}
          <div>
            <h3 className="text-sm font-semibold mb-2 text-muted-foreground">
              Table 1: Broad Questions
            </h3>
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableBody>
                  {/* Row 1: Question Texts */}
                  <TableRow>
                    {data.broad_questions.map((q, idx) => (
                      <TableCell key={idx} className="text-sm font-medium">
                        {q.question_text}
                      </TableCell>
                    ))}
                  </TableRow>
                  {/* Row 2: Weights */}
                  <TableRow className="bg-muted/50">
                    {data.broad_questions.map((q, idx) => (
                      <TableCell key={idx} className="text-sm text-muted-foreground font-mono">
                        {((q.weight ?? 0) * 100).toFixed(1)}%
                      </TableCell>
                    ))}
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Table 2: Customer Profiles (Cases × Parameters) */}
          <div>
            <h3 className="text-sm font-semibold mb-2 text-muted-foreground">
              Table 2: Customer Profiles (Normalized Values)
            </h3>
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Profile</TableHead>
                    <TableHead>Outcome</TableHead>
                    {data.parameters.map((param, idx) => (
                      <TableHead key={idx} className="text-right">
                        {param.name}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.customer_profiles.map((profile, pIdx) => (
                    <TableRow key={pIdx}>
                      <TableCell className="font-medium">{profile.label}</TableCell>
                      <TableCell>
                        {profile.outcome ? (
                          <CheckCircle className="h-4 w-4 text-green-500" />
                        ) : (
                          <XCircle className="h-4 w-4 text-red-500" />
                        )}
                      </TableCell>
                      {data.parameters.map((param, paramIdx) => {
                        const value = profile.parameter_values.find(
                          (pv) => pv.parameter_name === param.name
                        );
                        return (
                          <TableCell key={paramIdx} className="text-right font-mono">
                            {value ? value.normalized_value.toFixed(3) : '-'}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
