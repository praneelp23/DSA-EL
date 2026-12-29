#pragma once
#include "skiplist.h"

typedef struct Candidate {
    int slot, score, cores, ram, load, height;
    struct Candidate *left, *right;
} Candidate;

Candidate *avl_insert(Candidate *root, Candidate *node);
int select_worker(const Task *task, void *root);
