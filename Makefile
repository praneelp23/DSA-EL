CC = gcc
CFLAGS = -Wall -g -Iinclude -pthread

SRC_DIR = src
OBJ_DIR = obj

SRCS = $(wildcard $(SRC_DIR)/*.c)
SCHEDULER_OBJS = $(OBJ_DIR)/scheduler.o $(OBJ_DIR)/avl.o $(OBJ_DIR)/skiplist.o $(OBJ_DIR)/socket.o $(OBJ_DIR)/protocol.o
WORKER_OBJS    = $(OBJ_DIR)/worker.o $(OBJ_DIR)/socket.o $(OBJ_DIR)/protocol.o

all: create_dirs scheduler worker

create_dirs:
	@mkdir -p $(OBJ_DIR) logs

scheduler: $(SCHEDULER_OBJS)
	$(CC) $(CFLAGS) $^ -o $@

worker: $(WORKER_OBJS)
	$(CC) $(CFLAGS) $^ -o $@

$(OBJ_DIR)/%.o: $(SRC_DIR)/%.c
	$(CC) $(CFLAGS) -c $< -o $@

clean:
	rm -rf $(OBJ_DIR) scheduler worker scheduler_asan

ui-dev:
	cd frontend && npm run dev

ui-build:
	cd frontend && npm run build
$(OBJ_DIR)/%.o: | create_dirs

.PHONY: demo test
demo: all
	python3 scripts/demo.py

test: all
	$(CC) $(CFLAGS) scripts/matching_test.c src/avl.c src/skiplist.c -o obj/matching_test
	./obj/matching_test
	SCHEDULER_LOCAL_ONLY=1 python3 scripts/capability_test.py
