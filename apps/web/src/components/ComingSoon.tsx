import { Card } from './ui';

export function ComingSoon(props: { title: string; phase: string; features: string[] }) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">{props.title}</h1>
      <Card title={`Sẽ có ở ${props.phase}`}>
        <ul className="list-inside list-disc space-y-1.5 text-sm text-slate-300">
          {props.features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
