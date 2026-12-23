import {
  Armchair,
  Car,
  Coffee,
  Cpu,
  Laptop,
  Package,
  Refrigerator,
  Wrench,
} from 'lucide-react';
import type { ProductCategory } from '../types/billbox';

export function CategoryVisual({
  category,
  size = 'md',
}: {
  category: ProductCategory;
  size?: 'sm' | 'md' | 'lg';
}) {
  const boxSize =
    size === 'sm'
      ? 'w-9 h-9 rounded-lg'
      : size === 'lg'
      ? 'w-14 h-14 rounded-xl'
      : 'w-11 h-11 rounded-xl';
  const iconSize =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  const palette: Record<ProductCategory, string> = {
    Electronics: 'bg-slate-900 text-white',
    Appliances: 'bg-violet-50 text-violet-700 border border-violet-200',
    Furniture: 'bg-slate-100 text-slate-700 border border-slate-200',
    Vehicles: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
    Gadgets: 'bg-violet-700 text-white',
    'Home & Kitchen': 'bg-amber-50 text-amber-700 border border-amber-200',
    Tools: 'bg-slate-800 text-slate-100',
    Other: 'bg-slate-100 text-slate-600 border border-slate-200',
  };

  const Icon = (() => {
    switch (category) {
      case 'Electronics':
        return Laptop;
      case 'Appliances':
        return Refrigerator;
      case 'Furniture':
        return Armchair;
      case 'Vehicles':
        return Car;
      case 'Gadgets':
        return Cpu;
      case 'Home & Kitchen':
        return Coffee;
      case 'Tools':
        return Wrench;
      default:
        return Package;
    }
  })();

  return (
    <div
      className={`${boxSize} ${palette[category] || palette.Other} flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      <Icon className={iconSize} />
    </div>
  );
}
