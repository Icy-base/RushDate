import React from 'react';
import {
  Sparkles,
  Briefcase,
  Users,
  Plane,
  HeartPulse,
  GraduationCap,
} from 'lucide-react';
import type { EventCategoryKey } from '../types/calendar';

export const CategoryIcon: React.FC<{
  category: EventCategoryKey;
  className?: string;
}> = ({ category, className = 'w-4 h-4' }) => {
  switch (category) {
    case 'personal':
      return <Sparkles className={className} />;
    case 'work':
      return <Briefcase className={className} />;
    case 'social':
      return <Users className={className} />;
    case 'travel':
      return <Plane className={className} />;
    case 'health':
      return <HeartPulse className={className} />;
    case 'study':
      return <GraduationCap className={className} />;
  }
};
