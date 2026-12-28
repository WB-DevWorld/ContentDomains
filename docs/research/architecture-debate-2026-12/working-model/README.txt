PostgreSQL 16.16, private server, 4 cores, 15 GB memory. Settings changed from default:
shared_buffers=2GB work_mem=64MB maintenance_work_mem=1GB effective_cache_size=9GB max_wal_size=3GB (6GB while the cases ran)
random_page_cost=1.1 checkpoint_timeout=30min wal_level=minimal max_wal_senders=0 track_io_timing=on
Cases:     cases/run_cases.sh, then cases/h12_race.sh
Benchmark: create database bench; bench/1_base.sql; then per way (c, b, a in that order) bench/run.sh X build | read | write;
           7_b_small_index.sql after b; drop prod_c or prod_b between ways, delete rows of source 29999 from "said"; 6_results.sql at the end.
           2_build_a.sql drops "said" to save disk, so a goes last.
Known limits of the run: building b took 11 min 25 s in one go, longer than the 8 minutes we allowed ourselves. Paths in run.sh are those of our machine.
b2 ran after changes had been made to b, so its answers differ slightly from a, b and c.
schema_v1.sql and v1_attempts.sql are the first design. In v1_attempts.sql eleven of the sixteen checks only ask whether the needed column or table exists.
