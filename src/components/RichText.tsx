// Mise en forme légère autorisée dans les contenus : **gras**, *italique*, retours à la ligne, écriture mathématique (MathText).
import { Fragment } from 'react';
import { MathText } from './MathText';

export function RichText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((seg, j) =>
            seg.startsWith('**') && seg.endsWith('**') && seg.length > 4 ? <strong key={j}><MathText text={seg.slice(2, -2)} /></strong>
            : seg.startsWith('*') && seg.endsWith('*') && seg.length > 2 ? <em key={j}><MathText text={seg.slice(1, -1)} /></em>
            : <MathText key={j} text={seg} />)}
        </Fragment>
      ))}
    </>
  );
}
