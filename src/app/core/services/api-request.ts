import { HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export const apiUrl = (path: string) => `${environment.apiUrl}${path}`;

export const apiParams = (values: Record<string, string | number | boolean | undefined>) => {
  let httpParams = new HttpParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined) httpParams = httpParams.set(key, String(value));
  });
  return httpParams;
};
