import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, inject, Injector, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatAmount, formatDate } from '../../../shared/format';
import {
  ConsumptionPeriod,
  MeterAnomaly,
  MeterAnomalyKind,
  MeterReading,
  MeteredCommodity,
} from '../../../shared/meters';
import { COMMODITY_INFO, CommodityInfo } from '../../../shared/utility';
import { AuthApi } from '../../auth/auth-api';
import { ConfirmDelete } from '../../shared/confirm-delete';
import { MetersApi } from '../meters-api';

@Component({
  selector: 'app-meter-list',
  imports: [RouterLink, ConfirmDelete],
  templateUrl: './meter-list.html',
})
export class MeterListPage {
  private readonly api = inject(MetersApi);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthApi);

  protected readonly list = this.api.list;
  protected readonly readings = computed(() =>
    [...(this.list.hasValue() ? this.list.value().readings : [])].sort(
      (a, b) => b.readDate.localeCompare(a.readDate) || b.id - a.id,
    ),
  );
  protected readonly insights = computed(() =>
    this.list.hasValue() ? this.list.value().insights : [],
  );
  protected readonly hasForecast = computed(() =>
    this.insights().some((insight) => insight.forecast !== null),
  );
  protected readonly anomalies = computed(() =>
    this.insights().flatMap((insight) =>
      insight.anomalies.map((anomaly) => ({ ...anomaly, commodity: insight.commodity })),
    ),
  );
  private readonly periods = computed(
    () =>
      new Map<number, ConsumptionPeriod>(
        this.insights().flatMap((insight) =>
          insight.periods.map((period) => [period.readingId, period] as const),
        ),
      ),
  );
  private readonly anomaliesByReading = computed(
    () => new Map(this.anomalies().map((anomaly) => [anomaly.readingId, anomaly])),
  );
  protected readonly deleteError = signal('');
  protected readonly formatAmount = formatAmount;
  protected readonly formatDate = formatDate;

  protected info(commodity: MeteredCommodity): CommodityInfo {
    return COMMODITY_INFO[commodity];
  }

  protected periodFor(id: number): ConsumptionPeriod | undefined {
    return this.periods().get(id);
  }

  protected anomalyFor(id: number): MeterAnomaly | undefined {
    return this.anomaliesByReading().get(id);
  }

  protected anomalyLabel(kind: MeterAnomalyKind): string {
    const labels: Record<MeterAnomalyKind, string> = {
      high: 'High consumption',
      low: 'Low consumption',
      'meter-decrease': 'Meter decrease',
    };
    return labels[kind];
  }

  protected anomalyClass(kind: MeterAnomalyKind): string {
    return kind === 'high'
      ? 'bg-red-100 text-red-800'
      : kind === 'low'
        ? 'bg-yellow-100 text-yellow-800'
        : 'bg-orange-100 text-orange-800';
  }

  protected entryName(reading: MeterReading): string {
    return `${this.info(reading.commodity).label} ${formatDate(reading.readDate)}`;
  }

  protected async delete(reading: MeterReading): Promise<void> {
    this.deleteError.set('');
    try {
      await this.api.delete(reading.id);
      afterNextRender(() => this.document.getElementById('meters-heading')?.focus(), {
        injector: this.injector,
      });
    } catch {
      this.deleteError.set(`“${this.entryName(reading)}” could not be deleted. Please try again.`);
    }
  }
}
