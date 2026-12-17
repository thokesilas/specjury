import { Scale } from 'lucide-react';
import { Link } from '../lib/router';

export function Logo() {
  return (
    <Link to="/" className="brand" aria-label="SpecJury home">
      <span className="brand__mark" aria-hidden="true">
        <Scale size={18} strokeWidth={2.4} />
      </span>
      <span className="brand__word">
        SpecJury<span className="brand__dot">.</span>
      </span>
    </Link>
  );
}
