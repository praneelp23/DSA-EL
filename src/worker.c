#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/socket.h>
#include "socket.h"
#include "protocol.h"
#include "skiplist.h"

/*
 * execute_and_respond
 * -------------------
 * Runs 'command' via popen(), collects stdout, then sends the result
 * back to the Master using the Phase 2 framing protocol.
 *
 * Phase 2 change: both send() calls replaced with proto_send() so the
 * Master receives a properly framed message it can read with proto_recv().
 */
void execute_and_respond(int master_fd, const char *command) {
    FILE *fp = popen(command, "r");
    if (fp == NULL) {
        const char err[] = "Execution failed\n";
        /* Phase 2: framed send even for the error response */
        proto_send(master_fd, err, (uint32_t)strlen(err));
        return;
    }

    char buffer[1024];
    char result[4096] = "";

    while (fgets(buffer, sizeof(buffer), fp) != NULL) {
        /* Accumulate stdout; guard against buffer overflow */
        if (strlen(result) + strlen(buffer) < sizeof(result) - 1) {
            strcat(result, buffer);
        }
    }
    pclose(fp);

    /* Phase 2: framed send — 4-byte length prefix + stdout payload */
    proto_send(master_fd, result, (uint32_t)strlen(result));
}


// Live Linux metrics, or a fixed demonstration profile.
static int cores, ram, score, demo;
static unsigned long long last_total, last_idle;

static int report(int fd) {
    int available=ram, load=0;
    if (!demo) {
        char line[256];
        FILE *f=fopen("/proc/meminfo","r");
        if (!f) return -1;
        while (fgets(line,sizeof line,f)) {
            long kb;
            if (sscanf(line,"MemAvailable: %ld",&kb)==1) available=kb/1024;
            if (sscanf(line,"MemTotal: %ld",&kb)==1) ram=kb/1024;
        }
        fclose(f);
        f=fopen("/proc/stat","r");
        if (!f) return -1;
        unsigned long long u,n,s,i,w,h,k,t;
        int count=fscanf(f,"cpu %llu %llu %llu %llu %llu %llu %llu %llu",
                         &u,&n,&s,&i,&w,&h,&k,&t);
        fclose(f);
        if (count!=8) return -1;
        unsigned long long total=u+n+s+i+w+h+k+t, idle=i+w;
        if (total>last_total && idle>=last_idle && idle-last_idle<=total-last_total)
            load=100-100*(idle-last_idle)/(total-last_total);
        last_total=total;
        last_idle=idle;
        score=70*(cores<16?cores:16)/16+30*(ram<32768?ram:32768)/32768;
    }
    char buf[160];
    int len=snprintf(buf,sizeof buf,"CAP1 %d %d %d %d %d %d",
                     cores,ram,available,score,load,demo);
    return proto_send(fd,buf,len);
}

int main(int argc, char const *argv[]) {
    cores=sysconf(_SC_NPROCESSORS_ONLN);
    if (argc==8 && !strcmp(argv[2],"--cores") && !strcmp(argv[4],"--ram") &&
        !strcmp(argv[6],"--score")) {
        cores=atoi(argv[3]);
        ram=atoi(argv[5]);
        score=atoi(argv[7]);
        demo=1;
    }
    if ((!demo && argc!=2) || cores<1 || (demo && (ram<1 || score<0 || score>100))) {
        printf("Usage: ./worker <Master_IP> [--cores N --ram MB --score 0-100]\n");
        return -1;
    }

    int worker_id = getpid();

    printf("[WORKER %d] Starting...\n", worker_id);

    int master_fd = connect_to_server(argv[1], PORT);

    if (master_fd < 0) {
        printf("[WORKER %d] Failed to connect to Master.\n", worker_id);
        return -1;
    }

    printf("[WORKER %d] Connected to Master successfully!\n", worker_id);
    printf("[WORKER %d] STATUS: IDLE\n", worker_id);

    if (report(master_fd)) return 1;
    char command_buf[MAX_CMD_LEN+4];

    while (1) {
        /*
         * Phase 2 — framed recv:
         * Reads the 4-byte length header from the Master, then reads
         * exactly that many bytes into command_buf.  Handles partial
         * TCP reads internally — a command split across multiple TCP
         * segments is reassembled correctly before popen() is called.
         */
        uint32_t cmd_len = 0;
        int rc = proto_recv(master_fd,
                            command_buf,
                            (uint32_t)sizeof(command_buf),
                            &cmd_len);

        if (rc != 0) {
            printf("[WORKER %d] Master disconnected or framing error."
                   " Exiting.\n", worker_id);
            break;
        }

        if (!strcmp(command_buf,"@CAP1?")) {
            if (report(master_fd)) break;
            continue;
        }
        if (strncmp(command_buf,"RUN ",4)) break;
        printf("[WORKER %d] STATUS: BUSY\n", worker_id);
        printf("[WORKER %d] Executing: '%s'\n", worker_id, command_buf+4);

        execute_and_respond(master_fd, command_buf+4);

        printf("[WORKER %d] STATUS: IDLE\n", worker_id);
    }

    close(master_fd);
    return 0;
}
